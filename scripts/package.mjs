import {
  cpSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const backendOnly = process.argv.includes("--backend-only");
const read = (file) => JSON.parse(readFileSync(join(root, file), "utf8"));
const { version, engines, allowScripts } = read("package.json");
const target = backendOnly ? "api" : "site";
const id = `aidapass-${backendOnly ? "api-" : ""}${version}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const stage = join(root, "releases", id);
const writeJSON = (file, data) =>
  writeFileSync(join(stage, file), JSON.stringify(data, null, 2) + "\n");

// The server bundles @aidapass/shared. Preserve npm's hoisted and nested versions
// for external runtime modules without shipping workspace links or frontend tools.
function runtimePackage() {
  const { dependencies } = read("backend/package.json");
  delete dependencies["@aidapass/shared"];
  const { lockfileVersion, packages: lock } = read("package-lock.json");
  if (lockfileVersion !== 3) throw new Error("Expected an npm v3 lockfile");
  const name = "aidapass-runtime";
  const runtime = { name, version, engines, dependencies };
  const packages = { "": runtime };
  function include(parent, dependency, optional = false) {
    let prefix = parent ? parent + "/" : "";
    let path = prefix + "node_modules/" + dependency;
    while (!lock[path] && prefix) {
      prefix = prefix.slice(0, prefix.lastIndexOf("node_modules/"));
      path = prefix + "node_modules/" + dependency;
    }
    if (packages[path]) return;
    const entry = lock[path];
    if (!entry && optional) return;
    if (!entry || entry.link || entry.dev)
      throw new Error(
        `Missing production dependency ${dependency} for ${parent || name}`,
      );
    packages[path] = entry;
    for (const key of Object.keys(entry.dependencies ?? {})) include(path, key);
    for (const key of Object.keys(entry.optionalDependencies ?? {}))
      include(path, key, true);
    for (const key of Object.keys(entry.peerDependencies ?? {}))
      include(path, key, entry.peerDependenciesMeta?.[key]?.optional);
  }
  for (const key of Object.keys(dependencies)) {
    if (lock.backend?.dependencies?.[key] !== dependencies[key])
      throw new Error(`Backend lockfile out of date for ${key}`);
    include("", key);
  }
  writeJSON("package.json", {
    ...runtime,
    // The pinned driver ships the native binaries and declares gypfile: false.
    allowScripts: {
      "better-sqlite3": allowScripts["better-sqlite3"],
      sharp: allowScripts.sharp,
    },
    private: true,
    type: "module",
    scripts: {
      start: "node dist-server/index.js",
      db: "node dist-server/cli.js",
    },
  });
  writeJSON("package-lock.json", {
    name,
    version,
    lockfileVersion,
    requires: true,
    packages,
  });
}

mkdirSync(stage, { recursive: true });
runtimePackage();
for (const file of ["index.js", "cli.js"]) {
  cpSync(join(root, "backend/dist", file), join(stage, "dist-server", file));
}
if (!backendOnly) {
  cpSync(join(root, "frontend/dist"), join(stage, "dist"), {
    recursive: true,
    filter: (path) => !/\.(?:md|map)$/i.test(path),
  });
  // A Windows checkout may contain CRLF. Keep Linux deployment files executable by bash.
  mkdirSync(join(stage, "deploy"));
  for (const file of readdirSync(join(root, "deploy"))) {
    if (!/\.(?:sh|service|timer|conf|env\.example)$/.test(file)) continue;
    const contents = readFileSync(join(root, "deploy", file), "utf8").replace(
      /\r\n/g,
      "\n",
    );
    writeFileSync(join(stage, "deploy", file), contents);
  }
  cpSync(join(root, "docs/DEPLOYMENT.md"), join(stage, "docs/DEPLOYMENT.md"));
}
writeFileSync(
  join(stage, "README.md"),
  backendOnly
    ? [
        "# AidaPass API",
        "",
        "1. 运行 `node scripts/verify-release.mjs` 校验包内容，使用 Node.js 24 和 `npm ci --omit=dev` 安装生产依赖。",
        "2. 为 API 和数据库命令设置相同的 `NODE_ENV=production`、`APP_ORIGIN`（HTTPS 站点来源）、`DATABASE_PATH` 和 `UPLOAD_DIR`。数据和上传目录须位于版本目录外。",
        "3. 首次部署为 `AIDAPASS_AUTH_KEY` 生成 32 字节随机密钥，使用 64 位十六进制字符串。将密钥与数据库分开保管，升级或恢复时继续使用原密钥。注册、验证邮箱和重置密码还需配置 `EMAIL_API_URL`（HTTPS）、`EMAIL_API_KEY` 和 `EMAIL_FROM`。",
        "4. 升级前备份数据库和附件，运行 `npm run db -- migrate`。首次初始化 0 号管理员时，在服务器受信任的交互终端确认已显式设置 `DATABASE_PATH` 和 `AIDAPASS_AUTH_KEY`，执行 `npm run db -- init-owner`，按提示设置 admin 密码和验证器并离线保存恢复所需的账号 UUID。部署包不含初始账号凭证。",
        "5. 执行 `npm start` 启动 API，默认监听 127.0.0.1:3001。验证 `GET /api/health` 后，再通过站点实际验证登录和邮件投递。",
        "6. 外部 Agent 接入默认关闭。配置 `AGENT_ALERT_EMAIL` 为单一受控邮箱可启用站外告警，使用同一邮件服务。恢复快照前暂停投递并隔离外部接入。核查失败原因、修复配置后，可在目标机用 `npm run db -- retry-agent-alerts` 重排最终失败的告警。签发、接替和解除冻结需要管理员新的动态码，紧急冻结与撤销无需动态码。",
        "",
      ].join("\n")
    : "# AidaPass 部署包\n\n见[部署说明](docs/DEPLOYMENT.md)。静态站点在 dist/，API 和数据库工具在 dist-server/。\n",
);
cpSync(
  join(root, "scripts/verify-release.mjs"),
  join(stage, "scripts/verify-release.mjs"),
);
const files = {};
for (const item of readdirSync(stage, {
  recursive: true,
  withFileTypes: true,
})) {
  if (!item.isFile()) continue;
  const path = join(item.parentPath, item.name);
  files[relative(stage, path).replaceAll("\\", "/")] = createHash("sha256")
    .update(readFileSync(path))
    .digest("hex");
}
writeJSON("release-manifest.json", {
  version,
  target: "ubuntu-20.04-x86_64",
  component: target,
  node: "24",
  files,
});
execFileSync(process.execPath, [join(stage, "scripts/verify-release.mjs")], {
  stdio: "inherit",
});
const archive = stage + ".tar.gz";
execFileSync("tar", ["-czf", archive, "-C", stage, "."]);
writeFileSync(
  `${archive}.sha256`,
  `${createHash("sha256").update(readFileSync(archive)).digest("hex")}  ${id}.tar.gz\n`,
);
console.log(`Deployment package: ${relative(root, archive)}`);
