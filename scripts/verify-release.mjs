import { readFileSync } from "node:fs";
import { resolve, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(
  readFileSync(resolve(root, "release-manifest.json"), "utf8"),
);
const required = [
  "README.md",
  "dist-server/index.js",
  "dist-server/cli.js",
  "package.json",
  "package-lock.json",
];
if (manifest.component === "site")
  required.push(
    "dist/index.html",
    "dist/cat-login.js",
    "dist/login.html",
    "dist/login.js",
    "dist/auth.js",
    "docs/DEPLOYMENT.md",
    "deploy/install.sh",
    "deploy/aidapass.env.example",
    "deploy/aidapass.service",
    "deploy/nginx.conf",
  );
else if (manifest.component !== "api")
  throw new Error("Unknown release component.");
for (const name of required)
  if (!Object.hasOwn(manifest.files, name))
    throw new Error(`Missing release entry: ${name}`);
for (const [name, expected] of Object.entries(manifest.files)) {
  const file = resolve(root, name);
  if (!file.startsWith(root + sep)) throw new Error("Invalid manifest path.");
  if (
    /^(?:admin|data|tests|node_modules)\/|\.(?:sqlite.*|map|pem|key)$/.test(
      name,
    )
  )
    throw new Error(`Unexpected release file: ${name}`);
  const contents = readFileSync(file);
  if (name.startsWith("deploy/") && contents.includes(13))
    throw new Error(`Linux deployment files must use LF: ${name}`);
  if (
    /^dist(?:-server)?\/.*\.(?:html|js)$/.test(name) &&
    /workbuddy-cloud-sdk|ops-admin|ops-reviewer|__demo\.js|aidapass\.operations\.preview/.test(
      contents.toString("utf8"),
    )
  )
    throw new Error(`Unexpected legacy or demo login in ${name}`);
  if (
    name.startsWith("dist-server/") &&
    /(?:demo-(?:buyer|operator|other)|["']@aidapass\/shared[/"'])/.test(
      contents.toString("utf8"),
    )
  )
    throw new Error(
      `Unexpected sandbox identity or unbundled workspace in ${name}`,
    );
  const actual = createHash("sha256").update(contents).digest("hex");
  if (actual !== expected) throw new Error(`Release file mismatch: ${name}`);
}
console.log(`Verified ${Object.keys(manifest.files).length} release files.`);
