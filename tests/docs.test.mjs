import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, posix, resolve, sep } from "node:path";
import { test } from "node:test";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const current = ["README.md", "AGENTS.md"];
for (const file of readdirSync(join(root, "docs"), { recursive: true })) {
  const path = file.split(sep).join("/");
  if (path.endsWith(".md") && !path.startsWith("archive/"))
    current.push("docs/" + path);
}

// Resolve inline Markdown links relative to the document, excluding examples.
function links(file) {
  const source = read(file).replace(/```[^]*?```|`[^`\n]+`/g, "");
  const targets = [];
  for (const [, url] of source.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(?:https?:|mailto:|#)/i.test(url)) continue;
    const path = decodeURIComponent(url.split(/[?#]/)[0]);
    targets.push(posix.join(posix.dirname(file), path).replace(/\/$/, ""));
  }
  return targets;
}

test("current guides and archive index link to existing paths with exact case", () => {
  for (const file of [...current, "docs/archive/README.md"]) {
    for (const target of links(file)) {
      let dir = root;
      for (const part of target.split("/")) {
        assert.ok(readdirSync(dir).includes(part), file + " -> " + target);
        dir = join(dir, part);
      }
    }
  }
});

test("README lists every current guide and the archive index", () => {
  const index = new Set(links("README.md"));
  for (const file of [...current.slice(1), "docs/archive/README.md"])
    assert.ok(index.has(file), "Missing from README: " + file);
});

test("the local shop guide matches the operations in OpenAPI", () => {
  const { paths } = JSON.parse(read("shared/openapi.json"));
  const operations = Object.entries(paths).flatMap(([path, item]) =>
    Object.keys(item)
      .filter((key) =>
        /^(get|post|put|patch|delete|head|options|trace)$/.test(key),
      )
      .map((method) => method.toUpperCase() + " " + path),
  );
  const guide = read("docs/features/装备交易.md");
  const rows = [...guide.matchAll(/^\|\s+([A-Z]+)\s+`(\/[^`]+)`/gm)];
  const documented = rows.map(([, method, path]) => method + " " + path);
  assert.deepEqual(documented.sort(), operations.sort());
});

test("editorial guide and MCP tool names match the isolated OpenAPI contract", () => {
  const { paths } = JSON.parse(read("shared/editorial.openapi.json"));
  const operations = Object.entries(paths).flatMap(([path, item]) =>
    Object.entries(item).map(([method, operation]) =>
      [method.toUpperCase(), path, operation.operationId].join(" "),
    ),
  );
  const rows = read("docs/features/前线Agent接入.md").matchAll(
    /^\| ([A-Z]+) `(\/[^\x60]+)` \| `(\w+)`/gm,
  );
  const documented = Array.from(rows, ([, method, path, name]) =>
    [method, path, name].join(" "),
  );
  assert.deepEqual(documented.sort(), operations.sort());
});

test("site Agent guide matches the main contract and keeps token exchange internal", () => {
  const { paths } = JSON.parse(read("shared/main.openapi.json"));
  const prefix = "/api/agents/v1";
  const guide = read("docs/features/前线Agent接入.md");
  const exchange = prefix + "/token";
  assert.deepEqual(paths[exchange].post.security, [{ AgentClientSecret: [] }]);
  assert.match(guide, /^\| `POST \/token` \| [^`|\n]+\|/m);
  const operations = Object.entries(paths)
    .filter(([path]) => path.startsWith(prefix + "/") && path !== exchange)
    .flatMap(([path, item]) =>
      Object.entries(item).map(([method, operation]) =>
        [
          method.toUpperCase(),
          path.slice(prefix.length),
          operation.operationId,
        ].join(" "),
      ),
    );
  const rows = guide.matchAll(/^\| `([A-Z]+) (\/[^\x60]+)` \| `(\w+)`/gm);
  const documented = Array.from(rows, ([, method, path, name]) =>
    [method, path, name].join(" "),
  );
  for (const [path, tool] of [
    ["/api/feed", "searchNews"],
    ["/api/articles/{id}", "getPublicArticle"],
  ]) {
    assert.ok(paths[path]?.get);
    operations.push("GET " + path + " " + tool);
  }
  assert.deepEqual(documented.sort(), operations.sort());
});
