import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { startOperations } from "../scripts/operations/server.mjs";

test("独立演练不能占用管理员入口或登录端口", async () => {
  for (const port of [3147, 3167])
    await assert.rejects(startOperations(port), /管理员登录/);
});

test("operations reloads the entry and serves current assets after a web rebuild", async (t) => {
  const built = readFileSync(
    resolve(import.meta.dirname, "../frontend/dist/index.html"),
    "utf8",
  );
  // Simulate replacing the Vite entry without touching the user's running site.
  let entry = built.replaceAll(
    /\/assets\/index-[\w-]+\.(js|css)/g,
    "/assets/index-old.$1",
  );
  const { origin, close } = await startOperations(0, () => entry);
  t.after(close);
  const navigate = async () => (await fetch(origin + "/operations")).text();
  assert.match(await navigate(), /index-old\.js/);

  entry = built;
  const html = await navigate();
  assert.doesNotMatch(html, /index-old\.|cat-login\.js/);
  assert.match(html, /\/__demo\.js/);
  const assets = [
    ...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(js|css))"/g),
  ];
  assert.deepEqual(
    new Set(assets.map((match) => match[2])),
    new Set(["js", "css"]),
  );
  for (const [, path, ext] of assets) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.match(
      response.headers.get("content-type"),
      ext === "css" ? /text\/css/ : /javascript/,
    );
    await response.body.cancel();
  }
  // Both requests made on opening the AI tab must work on this very origin.
  const endpoint = origin + "/api/operations/ai";
  const admin = { headers: { Authorization: "Bearer ops-admin" } };
  const state = await fetch(endpoint, admin);
  const skills = await fetch(endpoint + "/skills", admin);
  assert.equal(state.status, 200);
  assert.equal(skills.status, 200);
  assert.equal((await state.json()).model, "本机示例（模拟）");
  assert.deepEqual((await skills.json()).items, []);
});

test("operations preview isolates identities, uploads and cookies from the main build", async (t) => {
  const { origin, close } = await startOperations(0);
  t.after(close);
  const get = (path, headers) => fetch(origin + path, { headers });
  const admin = { Authorization: "Bearer ops-admin" };
  const page = await get("/operations");
  assert.match(
    page.headers.get("content-security-policy"),
    /default-src 'self'/,
  );
  const html = await page.text();
  assert.match(html, /__demo\.js/);
  assert.doesNotMatch(
    html,
    /workbuddy-cloud-sdk|captureCatLogin|cat-login\.js/,
  );
  const chooser = await (await get("/login.html?next=operations")).text();
  for (const role of ["admin", "reviewer", "author"]) {
    assert.match(
      chooser,
      new RegExp(`data-account="ops-${role}">\\s*<strong>${role}</strong>`),
    );
    const card = await get("/api/profile/card", {
      Authorization: "Bearer ops-" + role,
    });
    const { profile, articleRole } = await card.json();
    assert.equal(profile.nickname, role);
    assert.equal(articleRole, role);
  }
  assert.equal(
    (
      await get("/api/operations/users", {
        Origin: "https://example.invalid",
        ...admin,
      })
    ).status,
    403,
  );
  assert.equal(
    (await get("/api/operations/users", { Authorization: "Bearer ops-author" }))
      .status,
    403,
  );
  const queue = await (await get("/api/reviews", admin)).json();
  assert.ok(queue.items.some((item) => item.hasPublishedVersion));
  const image = queue.items.find((item) =>
    item.cover?.startsWith("/api/uploads/"),
  ).cover;
  assert.equal((await get(image)).status, 404);
  assert.equal((await get(image, admin)).status, 200);
  const reviewer = { Authorization: "Bearer ops-reviewer" };
  const samplePath = "/api/operations/articles/sample-news-glasses";
  assert.equal((await get(samplePath, admin)).status, 200);
  assert.equal((await get(samplePath, reviewer)).status, 404);
  const samples = async (who) =>
    (await (await get("/api/operations/articles?q=sample-", who)).json()).total;
  assert.equal(await samples(admin), 2);
  assert.equal(await samples(reviewer), 0);
  const change = await fetch(origin + "/api/operations/sample-visibility", {
    method: "PATCH",
    headers: { ...admin, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ version: 0, enabled: true }),
  });
  assert.deepEqual(await change.json(), { enabled: true, version: 1 });
  assert.equal((await get(samplePath, reviewer)).status, 200);
  assert.equal(await samples(reviewer), 2);
  const cookie = (await get("/api/me/state")).headers.get("set-cookie");
  assert.match(cookie, /^ops_\d+_aidapass_visitor=/);
  assert.equal((await get("/api/shop/products")).status, 404);
  assert.equal((await get("/api/editorial/v1/capabilities")).status, 404);
  const root = resolve(import.meta.dirname, "..");
  for (const dir of ["frontend/dist", "backend/dist"]) {
    for (const file of readdirSync(join(root, dir), { recursive: true })) {
      if (!/\.(js|html)$/.test(file)) continue;
      assert.doesNotMatch(
        readFileSync(join(root, dir, file), "utf8"),
        /ops-admin|ops-reviewer|__demo\.js|aidapass\.operations\.preview/,
        file,
      );
    }
  }
});
