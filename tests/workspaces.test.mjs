import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve, relative, sep } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { tsImport } from "tsx/esm/api";
import { createApp } from "../backend/dist/app.js";
import { openDatabase } from "../backend/dist/database.js";
import { registerColumnMotion } from "../scripts/column-motion.mjs";

const root = resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(file, "utf8");

test("application sources consume shared contracts through the workspace package", () => {
  for (const workspace of ["frontend", "backend", "admin", "shared"]) {
    const folder = join(root, workspace);
    const files = readdirSync(join(folder, "src"), {
      recursive: true,
      withFileTypes: true,
    });
    for (const file of files) {
      if (!file.isFile() || !/\.[jt]sx?$/.test(file.name)) continue;
      const path = join(file.parentPath, file.name);
      const source = read(path);
      const imports = source.matchAll(
        /(?:\bfrom\s+|\bimport\s*(?:\(\s*)?)["']([^"']+)["']/g,
      );
      for (const [, spec] of imports) {
        if (spec.startsWith(".")) {
          const local = relative(folder, resolve(file.parentPath, spec));
          assert.ok(
            local !== ".." && !local.startsWith(".." + sep),
            path + " crosses workspace via " + spec,
          );
        }
        if (spec.startsWith("@aidapass/")) {
          assert.match(spec, /^@aidapass\/shared\//, path);
          assert.notEqual(workspace, "shared");
        }
      }
    }
  }
});

async function serve(t, app, db) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    app.emit("shutdown");
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    db.close();
  });
  return (path, init) =>
    fetch("http://127.0.0.1:" + server.address().port + path, init);
}

test("only column preview responses enable full motion, including lazy styles and the navigation spring", async (t) => {
  const dist = join(root, "frontend/dist");
  const db = openDatabase(":memory:");
  const app = createApp(db, { origin: "http://127.0.0.1" });
  registerColumnMotion(app, dist);
  const get = await serve(t, app, db);
  const checked = new Set();
  for (const name of readdirSync(join(dist, "assets"))) {
    if (!/\.(css|js)$/.test(name)) continue;
    const file = join(dist, "assets", name);
    const original = read(file);
    if (!original.includes("prefers-reduced-motion")) continue;
    const response = await get("/assets/" + name);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const preview = await response.text();
    assert.doesNotMatch(preview, /prefers-reduced-motion/);
    if (original.includes("(prefers-reduced-motion)")) {
      assert.ok(preview.includes("(width < 0px)"));
      checked.add("navigation");
    }
    if (original.includes(".pd-card")) {
      assert.ok(preview.includes("(width < 0px)"));
      checked.add("deck");
    }
    if (original.includes("@keyframes ap-enter")) {
      assert.ok(preview.includes("(width >= 0px)"));
      checked.add("entrance");
    }
    assert.equal(read(file), original);
  }
  assert.deepEqual(checked, new Set(["navigation", "deck", "entrance"]));
});

test("built site and API keep the test console and payment simulator out of the main application", async (t) => {
  const files = readdirSync(join(root, "frontend/dist"), { recursive: true });
  assert.ok(files.includes("index.html"));
  for (const name of ["login.html", "login.js", "auth.js", "cat-login.js"]) {
    assert.ok(files.includes(name), name);
    assert.doesNotMatch(
      read(join(root, "frontend/dist", name)),
      /workbuddy-cloud-sdk|__demo\.js/,
      name,
    );
  }
  assert.ok(!files.some((file) => /\.(?:md|sqlite|map)$/.test(file)));
  assert.doesNotMatch(
    read(join(root, "backend/dist/index.js")),
    /demo-operator|simulate-payment|@aidapass\/shared\/|editorial_stories|editorial-local|\/api\/editorial\//,
  );
  const db = openDatabase(":memory:");
  const get = await serve(
    t,
    createApp(db, { origin: "https://example.invalid", production: true }),
    db,
  );
  assert.equal((await get("/api/health")).status, 200);
  for (const path of [
    "/openapi.json",
    "/swagger-ui-bundle.js",
    "/__docs/mail",
  ]) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.doesNotMatch(
    read(join(root, "backend/dist/index.js")),
    /__docs\/mail|swagger-ui-bundle|Bearer demo-a/,
  );
  const catalog = await (await get("/api/content/catalog")).json();
  for (const item of catalog.gear) {
    assert.ok(
      files.includes(item.image.slice(1).split("/").join(sep)),
      item.image,
    );
  }
  assert.equal((await get("/api/shop/products")).status, 404);
  assert.equal((await get("/api/editorial/v1/capabilities")).status, 404);
  assert.equal((await get("/api/editorial/v1/submissions")).status, 404);
  assert.equal(
    db
      .prepare(
        "SELECT count(*) FROM sqlite_master WHERE name LIKE 'editorial_%'",
      )
      .pluck()
      .get(),
    0,
  );
  assert.equal((await get("/openapi.json")).status, 404);
});

test("editorial lab uses the news bundle without loading login or exposing the browser publishing form API", async (t) => {
  const { createEditorialLab } = await tsImport(
    "../backend/src/modules/editorial/local.ts",
    import.meta.url,
  );
  const db = openDatabase(":memory:");
  const get = await serve(
    t,
    createEditorialLab(db, [], join(root, "frontend/dist")),
    db,
  );
  const page = await (await get("/news")).text();
  assert.doesNotMatch(
    page,
    /workbuddy-cloud-sdk|captureCatLogin|cat-login\.js|__demo\.js/,
  );
  const entry = page.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/);
  assert.ok(entry);
  assert.equal((await get(entry[1])).status, 200);
  const guest = await get("/api/auth/session", {
    headers: {
      Cookie: "aidapass_member=" + "a".repeat(64),
      "X-AidaPass-Account": "ignored",
    },
  });
  assert.equal(guest.status, 200);
  assert.deepEqual(await guest.json(), { user: null });
  assert.equal(guest.headers.get("set-cookie"), null);
  assert.equal((await get("/api/auth/login", { method: "POST" })).status, 404);
  assert.equal((await get("/login.html")).status, 404);
  assert.equal((await get("/api/editorial/v1/submissions")).status, 401);
  assert.equal((await get("/api/shop/products")).status, 404);
});

test("local shop serves the independently built admin, shared OpenAPI and product images together", async (t) => {
  const { createSandbox } = await tsImport(
    "../backend/src/modules/commerce/sandbox.ts",
    import.meta.url,
  );
  const db = new Database(":memory:");
  const get = await serve(
    t,
    createSandbox(db, Date.now, {
      consoleDir: join(root, "admin/dist"),
      imageDir: join(root, "frontend/public/assets/products/cybersight-z1"),
    }),
    db,
  );
  const html = await (await get("/")).text();
  assert.match(html, /装备交易联调/);
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
  assert.ok(assets.length >= 2);
  for (const [, url] of assets) assert.equal((await get(url)).status, 200);
  const spec = await (await get("/openapi.json")).json();
  assert.deepEqual(spec, JSON.parse(read(join(root, "shared/openapi.json"))));
  const { items } = await (await get("/api/shop/products")).json();
  assert.ok(items.length);
  for (const item of items) assert.equal((await get(item.image)).status, 200);
});
