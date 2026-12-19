import type { Express, RequestHandler } from "express";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { confirmed } from "../agents/clients";
import { record } from "../agents/security";
import { fields, redactTokens } from "../agents/store";
import { openCredential, sealCredential } from "../auth/credentials";
import type { AdminWrite } from "../operations/routes";
import { configuredModel, type Model } from "./model";
import { discoverModels, validModelId } from "./discovery";
import {
  keyProviderMismatch,
  modelDiscovery,
  providerOptions as providers,
} from "@aidapass/shared/modelProviders";

type Connection = { provider: string; name: string; sealed: string };
type Stored = { version: number } & (
  Connection | { provider: null; name: null; sealed: null }
);

function endpoint(id: unknown) {
  const provider = providers.find((item) => item.id === id);
  assert(provider, "请选择支持的模型服务商。");
  return provider.url;
}

// Bind encrypted credentials to their destination and revision.
function context(version: number, url: string, name: string) {
  return JSON.stringify(["ai-model", version, url, name]);
}

export function registerModelSettings(
  app: Express,
  db: DB,
  guard: RequestHandler[],
  write: AdminWrite,
  deployment?: Model,
  send?: typeof fetch,
) {
  const path = "/api/operations/ai/model";
  const select = db.prepare<[], Stored>(
    "SELECT version,provider,name,sealed FROM ai_model_settings WHERE id=1",
  );
  const limit =
    deployment?.dailyLimit ?? Number(process.env.AI_DAILY_LIMIT ?? 20);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000)
    throw new Error("AI_DAILY_LIMIT 必须为 1 到 1000 的整数。");

  function status(demo = false) {
    const row = demo || deployment ? undefined : select.get();
    return {
      source: demo
        ? "demo"
        : deployment
          ? "environment"
          : row?.sealed
            ? "saved"
            : "none",
      version: row?.version ?? 0,
      name: deployment?.name ?? row?.name ?? null,
      provider: row?.provider ?? null,
      dailyLimit: limit,
      providers,
    };
  }
  function checkVersion(version: unknown) {
    assert(
      typeof version === "number" &&
        Number.isSafeInteger(version) &&
        version >= 0,
      "请提供有效的配置版本。",
    );
    if ((select.get()?.version ?? 0) !== version)
      throw new HttpError(409, "模型配置已变更，请刷新后重试。");
    return version;
  }
  function client(url: string, name: string, key: string, probe = false) {
    return configuredModel(
      {
        AI_MODEL_URL: url,
        AI_MODEL_NAME: name,
        AI_MODEL_KEY: key,
        AI_DAILY_LIMIT: String(limit),
      },
      send,
      probe,
    )!;
  }
  function decrypt(row: Connection & { version: number }) {
    return openCredential(
      db,
      context(row.version, endpoint(row.provider), row.name),
      row.sealed,
      "模型 API Key",
    );
  }
  function credential(provider: string, value: unknown) {
    if (value === undefined) {
      const row = select.get();
      assert(
        row?.sealed && row.provider === provider,
        "请先填写该服务商的 API Key。",
      );
      return decrypt(row);
    }
    assert(
      typeof value === "string" &&
        /^[\x21-\x7e]{8,512}$/.test(value) &&
        redactTokens(value) === value,
      "请输入服务商的 API Key。",
    );
    const mismatch = keyProviderMismatch(provider, value);
    assert(!mismatch, "请先将模型服务商切换为 " + mismatch + "。");
    return value;
  }
  function current(demo = false): Model | undefined {
    if (deployment || demo) return deployment;
    const row = select.get();
    if (!row?.sealed) return;
    return {
      ...client(endpoint(row.provider), row.name, decrypt(row)),
      checkCurrent: () => checkVersion(row.version),
    };
  }
  // Called under AdminWrite, after the session and role are rechecked.
  function commit(actorId: string, expected: unknown, value?: Connection) {
    const version = checkVersion(expected) + 1;
    if (!value && !select.get()?.sealed)
      throw new HttpError(409, "当前没有可断开的模型。");
    db.prepare(
      "INSERT OR REPLACE INTO ai_model_settings(id,version,provider,name,sealed) VALUES(1,?,?,?,?)",
    ).run(
      version,
      value?.provider ?? null,
      value?.name ?? null,
      value?.sealed ?? null,
    );
    record(db, {
      actorId,
      action: value ? "ai:model-save" : "ai:model-remove",
      version,
      reason: value?.provider ?? "断开模型",
    });
    return status();
  }
  const editable: RequestHandler = (_req, res, next) => {
    if (res.locals.fixtureIdentity || !res.locals.memberId)
      throw new HttpError(
        403,
        "演示身份不能接入真实模型，请使用主站管理员账号。",
      );
    if (deployment)
      throw new HttpError(409, "模型由服务器配置，请先由维护人员解除配置。");
    next();
  };
  app.get(path, ...guard, (_req, res) => {
    res.json(status(!!res.locals.fixtureIdentity));
  });
  let lookups: number[] = [];
  app.post(path + "/ids", ...guard, editable, (req, res, next) => {
    const { provider, url, key, version } = write(req, res, () => {
      const body: unknown = req.body;
      fields(body, ["version", "provider", "key"]);
      const version = checkVersion(body.version);
      const { provider } = body;
      assert(typeof provider === "string", "请选择模型服务商。");
      const url = endpoint(provider);
      const mode = modelDiscovery[provider];
      assert(mode, "该服务商暂不支持检索，请手动填写模型 ID。");
      assert(
        mode !== "public" || body.key === undefined,
        "查询公开目录无需提交密钥。",
      );
      const now = Date.now();
      lookups = lookups.filter((t) => now - t < 60000);
      if (lookups.length >= 12)
        throw new HttpError(429, "查询次数较多，请稍后重试。");
      const key = mode === "key" ? credential(provider, body.key) : undefined;
      lookups.push(now);
      return { provider, url, key, version };
    });
    const cancel = new AbortController();
    res.once("close", () => cancel.abort());
    discoverModels(provider, url, key, cancel.signal, send)
      .then((result) => {
        if (res.destroyed) return;
        write(req, res, () => checkVersion(version));
        res.json(result);
      })
      .catch(next);
  });
  let probes: number[] = [];
  app.put(path, ...guard, editable, (req, res, next) => {
    const candidate = confirmed(
      db,
      write,
      req,
      res,
      "ai:model-save",
      (_actor, body) => {
        fields(body, ["version", "provider", "name", "key"]);
        const version = checkVersion(body.version);
        const { provider } = body;
        assert(typeof provider === "string", "请选择模型服务商。");
        const url = endpoint(provider);
        const key = credential(provider, body.key);
        const name =
          provider === "opencode-go" && typeof body.name === "string"
            ? body.name.replace(/^opencode-go\//i, "")
            : body.name;
        assert(validModelId(name, key), "请核对模型 ID，勿填入密钥。");
        current()?.validate?.(name);
        const now = Date.now();
        probes = probes.filter((t) => now - t < 60000);
        if (probes.length >= 5)
          throw new HttpError(429, "测试次数较多，请稍后重试。");
        const sealed = sealCredential(db, context(version + 1, url, name), key);
        probes.push(now);
        return {
          version,
          value: { provider, name, sealed },
          probe: client(url, name, key, true),
        };
      },
    );
    // No transaction or user content crosses the network during this check.
    candidate.probe
      .generate("仅回复 OK。", "连接测试")
      .then(() =>
        res.json(
          write(req, res, (actor) =>
            commit(actor, candidate.version, candidate.value),
          ),
        ),
      )
      .catch(next);
  });
  app.delete(path, ...guard, editable, (req, res) => {
    res.json(
      confirmed(db, write, req, res, "ai:model-remove", (actor, body) => {
        fields(body, ["version"]);
        return commit(actor, body.version);
      }),
    );
  });
  return current;
}
