import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { article, lab, png } from "./editorial-fixture.mjs";

async function adapter(t, fixture, role, modern = false) {
  const script = fileURLToPath(
    new URL("../../scripts/editorial-mcp.mjs", import.meta.url),
  );
  const secret = fixture.clients.find((c) => c.id === role).token;
  const child = spawn(process.execPath, [script], {
    windowsHide: true,
    env: {
      ...process.env,
      EDITORIAL_PORT: new URL(fixture.base).port,
      AIDAPASS_EDITORIAL_KEY_FILE: "",
      AIDAPASS_EDITORIAL_TOKEN: secret,
    },
  });
  t.after(() => {
    child.stdin.end();
    child.kill();
  });
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  let count = 0;
  const _meta = {
    "io.modelcontextprotocol/protocolVersion": "2026-07-28",
    "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
    "io.modelcontextprotocol/clientCapabilities": {},
  };
  async function rpc(method, params = {}) {
    const id = ++count;
    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id,
        method,
        params: modern ? { ...params, _meta } : params,
      }) + "\n",
    );
    const { value } = await lines.next();
    assert.ok(
      value && !value.includes(secret),
      "MCP should answer without exposing tokens",
    );
    const msg = JSON.parse(value);
    assert.equal(msg.id, id);
    if (modern && msg.result) assert.equal(msg.result.resultType, "complete");
    return msg;
  }
  if (modern) {
    const msg = await rpc("server/discover");
    assert.ok(msg.result.supportedVersions.includes("2026-07-28"));
  } else {
    const msg = await rpc("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    assert.equal(msg.result.protocolVersion, "2025-11-25");
    child.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) +
        "\n",
    );
  }
  const {
    result: { tools },
  } = await rpc("tools/list");
  for (const tool of tools) assert.doesNotMatch(JSON.stringify(tool), /\$ref/);
  async function call(name, args) {
    const { result } = await rpc("tools/call", { name, arguments: args });
    assert.ok(!result.isError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  return { rpc, call, names: tools.map((tool) => tool.name) };
}

test(
  "local MCP advertises only permitted operations. HTTP and independent stdio agents can share one editorial workflow",
  { timeout: 15000 },
  async (t) => {
    const f = await lab(t);
    const w = await adapter(t, f, "writer");
    const r = await adapter(t, f, "reviewer", true);
    assert.ok(!w.names.includes("reviewSubmission"));
    assert.ok(!w.names.includes("publishSubmission"));
    assert.ok(r.names.includes("reviewSubmission"));
    assert.ok(!r.names.includes("createDraft"));
    assert.equal(
      (await w.rpc("tools/call", { name: "reviewSubmission", arguments: {} }))
        .error.code,
      -32602,
    );
    const caps = await w.call("getCapabilities", {});
    assert.equal(caps.role, "writer");
    const img = await w.call("uploadAsset", {
      base64: png.toString("base64"),
      mime: "image/png",
      idempotencyKey: randomUUID(),
    });
    const input = { ...article, cover: img.url, idempotencyKey: randomUUID() };
    const draft = await w.call("createDraft", input);
    assert.deepEqual(await w.call("createDraft", input), draft);
    const { id, version } = draft;
    await w.call("submitForReview", {
      id,
      version,
      idempotencyKey: randomUUID(),
    });
    const queue = await r.call("listSubmissions", { status: "pending" });
    assert.equal(queue.items[0].id, id);
    assert.equal(
      (await r.call("getSubmission", { id })).content.cover,
      img.url,
    );
    const { result } = await r.rpc("tools/call", {
      name: "getAsset",
      arguments: { name: img.name },
    });
    assert.equal(result.content[0].data, png.toString("base64"));
    await r.call("reviewSubmission", {
      id,
      version,
      decision: "approve",
      idempotencyKey: randomUUID(),
    });
    await f.publish(id, version);
    assert.equal((await f.read("/api/articles/" + id)).title, article.title);
    const next = await w.call("reviseDraft", {
      ...article,
      title: "MCP 更新",
      id,
      version,
      idempotencyKey: randomUUID(),
    });
    assert.equal(next.publishedVersion, 1);
    assert.equal(next.version, 2);
    const bad = await w.rpc("tools/call", {
      name: "getSubmission",
      arguments: { id: "../other" },
    });
    assert.ok(bad.result.isError);
  },
);
