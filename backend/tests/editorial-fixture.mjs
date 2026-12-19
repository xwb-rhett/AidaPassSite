import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";

export const { createEditorialLab } = await tsImport(
  "../src/modules/editorial/local.ts",
  import.meta.url,
);
const { openDatabase } = await tsImport(
  "../src/database/index.ts",
  import.meta.url,
);
export const article = {
  title: "前线接口联调样稿",
  tag: "AI 动态",
  body: "这是隔离的本机联调稿件。",
  sources: ["https://example.org/source"],
};
export const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5+n68AAAAASUVORK5CYII=",
  "base64",
);
export function credentials() {
  return ["writer", "writer-two", "reviewer", "publisher"].map((id) => ({
    id,
    role: id.split("-")[0],
    token: randomBytes(32).toString("hex"),
  }));
}
export async function lab(t, filename = ":memory:", clients = credentials()) {
  const db = openDatabase(filename);
  const app = createEditorialLab(db, clients);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const base = origin + "/api/editorial/v1";
  const auth = (name) => "Bearer " + clients.find((c) => c.id === name).token;
  async function call(actor, path, body, status = 200, options = {}) {
    const method = options.method ?? (body === undefined ? "GET" : "POST");
    const res = await fetch((options.raw ? origin : base) + path, {
      method,
      headers: {
        ...(actor ? { Authorization: auth(actor) } : {}),
        ...(body !== undefined
          ? {
              "Content-Type": Buffer.isBuffer(body)
                ? "image/png"
                : "application/json",
              "Idempotency-Key": options.key ?? randomUUID(),
            }
          : {}),
        ...options.headers,
      },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    const data = res.headers.get("content-type")?.startsWith("image/")
      ? Buffer.from(await res.arrayBuffer())
      : await res.json();
    assert.equal(
      res.status,
      status,
      method + " " + path + " " + JSON.stringify(data).slice(0, 200),
    );
    return data;
  }
  const read = (path, status) =>
    call(null, path, undefined, status, { raw: true });
  const create = (input = article, options) =>
    call("writer", "/submissions", input, 201, options);
  const revise = (id, version, input = article, status = 200, options) =>
    call("writer", "/submissions/" + id, { ...input, version }, status, {
      method: "PUT",
      ...options,
    });
  const submit = (id, version) =>
    call("writer", "/submissions/" + id + "/submit", { version });
  const review = (id, version) =>
    call("reviewer", "/submissions/" + id + "/review", {
      version,
      decision: "approve",
    });
  const publish = (id, version) =>
    call("publisher", "/submissions/" + id + "/publish", { version });
  const release = async (id, version) => {
    await submit(id, version);
    await review(id, version);
    return publish(id, version);
  };
  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    app.emit("shutdown");
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    db.close();
  }
  t.after(close);
  return {
    db,
    origin,
    base,
    auth,
    clients,
    call,
    read,
    create,
    revise,
    submit,
    review,
    publish,
    release,
    close,
  };
}
