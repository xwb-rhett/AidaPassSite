import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../dist/app.js";
import { openDatabase } from "../dist/database.js";

export const origin = "http://localhost:3000";
export const clients = "/api/operations/agents";
export const api = "/api/agents/v1";
export const stories = api + "/submissions";
export const assets = api + "/assets";
export const capabilities = api + "/capabilities";
export const statusPath = api + "/status";
export const tokenPath = api + "/token";
export const eventsPath = clients + "/events";
export const freezePath = clients + "/freeze";
export const writerActions = [
  "upload",
  "create",
  "revise",
  "submit",
  "cancel",
  "withdraw-request",
];
export const grant = {
  name: "采编甲",
  role: "writer",
  days: 1,
};
export const article = {
  title: "开源语音项目",
  tag: "新鲜科技",
  body: "离线识别实测",
  sources: ["https://example.org/project"],
};
export const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
export const asset = ({ url }) => assets + "/" + url.split("/").at(-1);
export const submission = ({ id }) => stories + "/" + id;
export const publicArticle = ({ id }) => "/api/articles/" + id;
export const humanReview = ({ id }) => "/api/reviews/" + id;

export async function site(t, enabled = true, sendAgentAlert, aiModel) {
  const dir = mkdtempSync(join(tmpdir(), "aidapass-main-agents-"));
  let db, app, server, url;
  let forwardedSecret = false;
  async function stop() {
    if (server) {
      app.emit("shutdown");
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closed;
      server = undefined;
    }
    db?.close();
  }
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
    assert.equal(
      forwardedSecret,
      false,
      "Agent keys must never be sent to the member identity provider",
    );
  });
  async function start(mode, notifications = true) {
    if (server) await stop();
    db = openDatabase(join(dir, "site.sqlite"));
    app = createApp(db, {
      origin,
      aiModel,
      sendAgentAlert: notifications ? sendAgentAlert : undefined,
      uploadDir: join(dir, "uploads"),
      ...(mode === "default" ? {} : { agentApi: mode }),
      articleRoles: {
        admin: "admin",
        editor: "reviewer",
        robot: "agent-writer",
        audit: "agent-reviewer",
      },
      profileFetch: async (_, { headers }) => {
        const sub = headers.Authorization.slice(7);
        if (/^ap(agt|acc)_/i.test(sub)) forwardedSecret = true;
        return ["admin", "editor", "author", "robot", "audit"].includes(sub)
          ? Response.json({ sub })
          : new Response(null, { status: 401 });
      },
    });
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    url = "http://127.0.0.1:" + server.address().port;
  }
  await start(enabled);
  async function call(
    who,
    path,
    body,
    status = 200,
    {
      key = randomUUID(),
      method = body === undefined ? "GET" : "POST",
      headers,
      replay,
    } = {},
  ) {
    const image = Buffer.isBuffer(body);
    const response = await fetch(url + path, {
      method,
      headers: {
        Origin: origin,
        ...(who && {
          Authorization:
            "Bearer " + (typeof who === "string" ? who : who.accessToken),
        }),
        ...(body !== undefined && {
          "Content-Type": image ? "image/png" : "application/json",
        }),
        ...(body !== undefined &&
          path.startsWith(api) &&
          key !== null && { "Idempotency-Key": key }),
        ...headers,
      },
      body: image ? body : JSON.stringify(body),
    });
    const data = response.headers
      .get("content-type")
      ?.includes("application/json")
      ? await response.json()
      : Buffer.from(await response.arrayBuffer());
    if (status === null) return response.status;
    assert.equal(
      response.status,
      status,
      method + " " + path + " " + (data.error || ""),
    );
    if (replay !== undefined)
      assert.equal(
        response.headers.get("idempotency-replayed"),
        replay ? "true" : null,
      );
    return data;
  }
  const exchange = (token, status = 200) =>
    call(token, tokenPath, {}, status, { key: null });
  const issue = async (fields = {}, status = 201) => {
    const response = await call(
      "admin",
      clients,
      {
        ...grant,
        ...(fields.role !== "reviewer" && { actions: writerActions }),
        ...fields,
      },
      status,
    );
    return status === 201
      ? { ...response, ...(await exchange(response.token)) }
      : response;
  };
  const assign = (row, fields = {}, status = 201) =>
    issue(
      {
        name: "复核",
        role: "reviewer",
        actions: ["review"],
        articleIds: [row.id],
        articleVersions: [row.version],
        ...fields,
      },
      status,
    );
  const freeze = (scope, targetId, frozen = true, status = 200) =>
    call(
      "admin",
      freezePath,
      { scope, targetId, frozen, reason: "核查授权" },
      status,
    );
  const revoke = (client, status = 200) =>
    call("admin", clients + "/" + client.id + "/revoke", {}, status);
  const get = (who, path, status = 200) => call(who, path, undefined, status);
  const create = (who, fields = {}, options) =>
    call(who, stories, { ...article, ...fields }, 201, options);
  const revise = (who, row, fields = {}, status = 200) =>
    call(
      who,
      submission(row),
      { ...article, ...fields, version: row.version },
      status,
      { method: "PUT" },
    );
  const submit = (who, row, status = 200, options) =>
    call(
      who,
      submission(row) + "/submit",
      { version: row.version },
      status,
      options,
    );
  const decide = (row, decision = "approve", status = 200) =>
    call(
      "editor",
      humanReview(row),
      {
        version: row.version,
        decision,
        ...(decision === "reject" && { note: "请补充出处" }),
      },
      status,
    );
  const review = (who, row, decision = "approve", status = 200, options) =>
    call(
      who,
      submission(row) + "/review",
      {
        version: row.version,
        decision,
        note: decision === "reject" ? "补充来源" : "已核对来源",
      },
      status,
      options,
    );
  const cancel = (who, row, status = 200, options) =>
    call(
      who,
      submission(row) + "/cancel",
      { version: row.version },
      status,
      options,
    );
  const requestWithdrawal = (who, row, status = 200, options) =>
    call(
      who,
      submission(row) + "/withdraw-request",
      { version: row.version, note: "撤下修订" },
      status,
      options,
    );
  return {
    call,
    get,
    issue,
    exchange,
    assign,
    freeze,
    revoke,
    create,
    revise,
    submit,
    review,
    decide,
    cancel,
    requestWithdrawal,
    start,
    get db() {
      return db;
    },
    get url() {
      return url;
    },
    endStreams: () => app.emit("shutdown"),
    incomingRequest: () => once(server, "request"),
  };
}
