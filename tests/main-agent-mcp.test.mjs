import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { startOperations } from "../scripts/operations/server.mjs";

const script = fileURLToPath(
  new URL("../scripts/editorial-mcp.mjs", import.meta.url),
);
async function adapter(t, origin, token) {
  const proc = spawn(process.execPath, [script, "--site"], {
    windowsHide: true,
    env: {
      ...process.env,
      AIDAPASS_AGENT_ORIGIN: origin,
      AIDAPASS_AGENT_TOKEN: token,
      AIDAPASS_AGENT_KEY_FILE: "",
    },
  });
  t.after(() => {
    proc.stdin.end();
    proc.kill();
  });
  const lines = createInterface({ input: proc.stdout })[Symbol.asyncIterator]();
  let id = 0;
  async function rpc(method, params = {}, errorCode) {
    proc.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) + "\n",
    );
    const { value } = await lines.next();
    assert.ok(
      value && !value.includes(token) && !/apacc_[a-f0-9]{64}/i.test(value),
      "MCP replies must not contain credentials",
    );
    const reply = JSON.parse(value);
    assert.equal(reply.id, id);
    if (errorCode !== undefined) {
      assert.equal(reply.error?.code, errorCode);
      assert.equal(reply.result, undefined);
      return;
    }
    assert.equal(reply.error, undefined);
    return reply.result;
  }
  const init = await rpc("initialize", { protocolVersion: "2025-11-25" });
  assert.equal(init.serverInfo.name, "aidapass-frontline");
  const { tools } = await rpc("tools/list");
  for (const tool of tools) {
    assert.doesNotMatch(
      JSON.stringify(tool.inputSchema),
      /\$ref|"Origin"|"Authorization"|"Range"/,
    );
  }
  async function call(name, args = {}, error = false) {
    const result = await rpc("tools/call", { name, arguments: args });
    assert.equal(result.isError, error, result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  return { names: tools.map((x) => x.name).sort(), call, rpc };
}

test(
  "site MCP uses only site Agent tools and the same author, review queue and withdrawal policy as HTTP",
  { timeout: 20000 },
  async (t) => {
    const { origin, close } = await startOperations(0);
    t.after(close);
    async function admin(body, path = "") {
      const r = await fetch(origin + "/api/operations/agents" + path, {
        method: "POST",
        headers: {
          Origin: origin,
          Authorization: "Bearer ops-admin",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      assert.equal(r.ok, true);
      return r.json();
    }
    const grant = {
      name: "采编甲",
      days: 3,
      role: "writer",
      actions: [
        "upload",
        "create",
        "revise",
        "submit",
        "cancel",
        "withdraw-request",
      ],
    };
    const author = await admin(grant);
    const observer = await admin({ ...grant, actions: [] });
    const writer = await adapter(t, origin, author.token);
    const reader = await adapter(t, origin, observer.token);
    const read = [
      "getCapabilities",
      "getStatus",
      "searchNews",
      "getPublicArticle",
      "getAsset",
      "listSubmissions",
      "getSubmission",
    ];
    assert.deepEqual(
      writer.names,
      [
        ...read,
        "uploadAsset",
        "createDraft",
        "reviseDraft",
        "submitForReview",
        "requestWithdrawal",
        "cancelSubmission",
      ].sort(),
    );
    assert.deepEqual(reader.names, read.sort());
    assert.equal((await writer.call("getCapabilities")).role, "writer");
    const base64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADklEQVR4nGP4DwYMEAoAU7oL9ZisIGcAAAAASUVORK5CYII=";
    const upload = await writer.call("uploadAsset", {
      base64,
      mime: "image/png",
      idempotencyKey: randomUUID(),
    });
    const copy = {
      title: "主站 MCP 测试",
      body: "跨端校验",
      tag: "新鲜科技",
      cover: upload.url,
      sources: ["https://example.org/release"],
      idempotencyKey: randomUUID(),
    };
    await reader.rpc(
      "tools/call",
      { name: "createDraft", arguments: copy },
      -32602,
    );
    const draft = await writer.call("createDraft", copy);
    assert.deepEqual(await writer.call("createDraft", copy), draft);
    assert.equal(
      (await writer.call("createDraft", { ...copy, title: "同键不同稿" }, true))
        .status,
      409,
    );
    const { id } = draft;
    const asset = { name: upload.url.split("/").at(-1) };
    assert.equal(
      (await reader.call("getSubmission", { id }, true)).status,
      404,
    );
    assert.equal((await reader.call("getAsset", asset, true)).status, 404);
    const pending = await writer.call("submitForReview", {
      id,
      version: draft.version,
      idempotencyKey: randomUUID(),
    });
    assert.equal((await reader.call("getStatus")).counts.pending, 0);
    const audit = await admin({
      ...grant,
      name: "复核乙",
      role: "reviewer",
      actions: ["review"],
      articleIds: [id],
      articleVersions: [pending.version],
    });
    const reviewer = await adapter(t, origin, audit.token);
    assert.deepEqual(reviewer.names, [...read, "reviewSubmission"].sort());
    assert.equal((await reviewer.call("getStatus")).counts.pending, 1);
    assert.equal(
      (await reviewer.call("listSubmissions", { status: "pending" })).items[0]
        .id,
      id,
    );
    const item = await reviewer.call("getSubmission", { id });
    assert.deepEqual(item.sources, copy.sources);
    const image = await reviewer.rpc("tools/call", {
      name: "getAsset",
      arguments: asset,
    });
    assert.equal(image.content[0].data, base64);
    const review = {
      id,
      version: pending.version,
      decision: "approve",
      note: "来源已核对",
      idempotencyKey: randomUUID(),
    };
    await writer.rpc(
      "tools/call",
      { name: "reviewSubmission", arguments: review },
      -32602,
    );
    await reviewer.rpc(
      "tools/call",
      { name: "publishSubmission", arguments: review },
      -32602,
    );
    const advice = await reviewer.call("reviewSubmission", review);
    const url = origin + "/api/articles/" + id;
    assert.equal(advice.status, "pending");
    assert.equal((await fetch(url)).status, 404);
    const approved = await fetch(origin + "/api/reviews/" + id, {
      method: "POST",
      headers: {
        Origin: origin,
        Authorization: "Bearer ops-reviewer",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ version: pending.version, decision: "approve" }),
    });
    assert.equal(approved.status, 200);
    const live = await approved.json();
    assert.equal(
      (await reviewer.call("getSubmission", { id }, true)).status,
      404,
    );
    assert.deepEqual((await reviewer.call("getStatus")).articleIds, []);
    assert.equal((await reviewer.call("getAsset", asset, true)).status, 404);
    assert.equal(
      (await reviewer.call("reviewSubmission", review, true)).status,
      404,
    );
    assert.equal(
      (await reader.call("searchNews", { q: "主站 MCP" })).items[0].id,
      id,
    );
    assert.equal(
      (await reader.call("getPublicArticle", { id })).title,
      copy.title,
    );
    assert.equal((await (await fetch(url)).json()).title, copy.title);
    await admin({}, "/" + author.client.id + "/revoke");
    assert.equal((await writer.call("createDraft", copy, true)).status, 401);
    const replacement = await admin({
      ...grant,
      name: "采编丙",
      profileId: author.client.profileId,
    });
    const next = await adapter(t, origin, replacement.token);
    assert.equal(
      (await next.call("getStatus")).profileId,
      author.client.profileId,
    );
    assert.equal(
      (
        await next.call(
          "reviseDraft",
          { ...copy, id, version: pending.version },
          true,
        )
      ).status,
      409,
    );
    const revised = await next.call("reviseDraft", {
      ...copy,
      title: "主站更新",
      id,
      version: live.version,
      idempotencyKey: randomUUID(),
    });
    assert.equal(revised.hasPublishedVersion, true);
    assert.equal(revised.author, live.author);
    const withdrawn = await next.call("requestWithdrawal", {
      id,
      version: revised.version,
      note: "保留草稿",
      idempotencyKey: randomUUID(),
    });
    assert.equal(withdrawn.status, "draft");
    const revision = await next.call("submitForReview", {
      id,
      version: revised.version,
      idempotencyKey: randomUUID(),
    });
    const cancel = await next.call("cancelSubmission", {
      id,
      version: revision.version,
      idempotencyKey: randomUUID(),
    });
    assert.equal(cancel.status, "draft");
    assert.equal((await (await fetch(url)).json()).title, copy.title);
    assert.equal((await next.call("getSubmission", { id })).history.length, 6);
    await admin({ scope: "all", frozen: true, reason: "模拟冻结" }, "/freeze");
    assert.equal((await next.call("getStatus", {}, true)).status, 401);
    assert.equal(
      (await reader.call("getPublicArticle", { id })).title,
      copy.title,
    );
  },
);

test("MCP refreshes internally, omits both credentials on public requests and never follows redirects", async (t) => {
  const long = "apagt_" + "a".repeat(64);
  const short = "apacc_" + "b".repeat(64);
  const seen = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    const auth = req.headers.authorization;
    seen.push([
      url.pathname,
      auth === undefined
        ? "public"
        : auth === "Bearer " + long
          ? "long"
          : auth === "Bearer " + short
            ? "short"
            : "unexpected",
    ]);
    res.setHeader("Content-Type", "application/json");
    if (url.pathname.endsWith("/token"))
      return res.end(
        JSON.stringify({
          accessToken: short,
          expiresAt: new Date(Date.now() + 10000).toISOString(),
        }),
      );
    if (url.pathname.endsWith("/capabilities"))
      return res.end(JSON.stringify({ role: "writer", actions: [] }));
    if (url.pathname === "/api/feed")
      return res.end(
        JSON.stringify({ items: [], section: url.searchParams.get("section") }),
      );
    if (url.pathname.endsWith("/other"))
      return res.end(JSON.stringify({ section: "literacy" }));
    if (url.pathname.endsWith("/status")) {
      res.writeHead(302, { Location: "/unexpected" });
      return res.end();
    }
    res.end("{}");
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const client = await adapter(
    t,
    "http://127.0.0.1:" + server.address().port,
    long,
  );
  assert.equal((await client.call("searchNews")).section, "news");
  assert.equal(
    (await client.call("getPublicArticle", { id: "other" }, true)).status,
    404,
  );
  await client.call("getStatus", {}, true);
  assert.deepEqual(seen, [
    ["/api/agents/v1/token", "long"],
    ["/api/agents/v1/capabilities", "short"],
    ["/api/feed", "public"],
    ["/api/articles/other", "public"],
    ["/api/agents/v1/token", "long"],
    ["/api/agents/v1/status", "short"],
  ]);
});

test("site MCP discards invalid refresh responses and reports exchange failures without leaking their bodies", async (t) => {
  const long = "apagt_" + "a".repeat(64);
  const short = "apacc_" + "b".repeat(64);
  const expiresAt = new Date(Date.now() + 600000).toISOString();
  let exchanges = 0;
  const requests = [];
  const server = createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    const send = (value) => res.end(JSON.stringify(value));
    if (req.url.endsWith("/token")) {
      switch (++exchanges) {
        case 1:
          return send({
            accessToken: short,
            expiresAt: new Date(Date.now() + 10000),
          });
        case 2:
          return send({ accessToken: "invalid", expiresAt });
        case 3:
          return send({ accessToken: short, expiresAt: "invalid" });
        case 4:
          return send({ accessToken: short, expiresAt: new Date(0) });
        case 5:
        case 6:
          res.statusCode = exchanges === 5 ? 401 : 429;
          return send({ error: long });
        default:
          return send({ accessToken: short, expiresAt });
      }
    }
    requests.push([req.url, req.headers.authorization === "Bearer " + short]);
    send({ role: "writer", actions: [] });
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const client = await adapter(
    t,
    "http://127.0.0.1:" + server.address().port,
    long,
  );
  for (let i = 0; i < 3; i++) await client.call("getStatus", {}, true);
  for (const status of [401, 429])
    assert.equal((await client.call("getStatus", {}, true)).status, status);
  assert.equal((await client.call("getStatus")).role, "writer");
  assert.equal(exchanges, 7);
  assert.deepEqual(requests, [
    ["/api/agents/v1/capabilities", true],
    ["/api/agents/v1/status", true],
  ]);
});

test("site MCP rejects remote cleartext origins before connecting", async () => {
  const proc = spawn(process.execPath, [script, "--site"], {
    windowsHide: true,
    env: {
      ...process.env,
      AIDAPASS_AGENT_ORIGIN: "http://example.invalid",
      AIDAPASS_AGENT_KEY_FILE: "",
      AIDAPASS_AGENT_TOKEN: "apagt_" + "0".repeat(64),
    },
  });
  let error = "";
  proc.stderr.on("data", (chunk) => {
    error += chunk;
  });
  const [code] = await once(proc, "close");
  assert.notEqual(code, 0);
  assert.match(error, /主站 HTTPS/);
  assert.doesNotMatch(error, /apagt_0/);
});
