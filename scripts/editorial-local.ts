import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { openDatabase } from "../backend/src/database";
import { createEditorialLab } from "../backend/src/modules/editorial/local";
import type { Client } from "../backend/src/modules/editorial/routes";

if (process.env.NODE_ENV === "production")
  throw new Error("生产环境禁用前线联调。");
const port = Number(process.env.EDITORIAL_PORT ?? 3127);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("EDITORIAL_PORT 无效。");

const base = resolve(import.meta.dirname, "../data/editorial-local");
const keys = join(base, "keys");
const webDir = resolve(import.meta.dirname, "../frontend/dist");
if (!existsSync(keys)) {
  mkdirSync(keys, { recursive: true, mode: 0o700 });
  for (const role of ["writer", "reviewer", "publisher"])
    writeFileSync(
      join(keys, role + ".key"),
      randomBytes(32).toString("hex") + "\n",
      { flag: "wx", mode: 0o600 },
    );
}
const clients: Client[] = [];
for (const file of readdirSync(keys)) {
  if (!file.endsWith(".key")) continue;
  const match = /^(writer|reviewer|publisher)(?:-[a-z0-9_-]+)?\.key$/.exec(
    file,
  );
  if (!match) throw new Error("运营密钥文件名无效。");
  clients.push({
    id: file.slice(0, -4),
    role: match[1] as Client["role"],
    token: readFileSync(join(keys, file), "utf8").trim(),
  });
}
if (!clients.length) throw new Error("没有可用的前线联调身份。");
const db = openDatabase(join(base, "editorial-local.sqlite"));
const web = existsSync(join(webDir, "index.html"));
const app = createEditorialLab(db, clients, web ? webDir : undefined);
const server = app.listen(port, "127.0.0.1", () => {
  const origin = "http://127.0.0.1:" + port;
  console.log("前线联调仅限本机", origin + "/openapi.json");
  console.log("密钥目录", keys, "。每个客户端只需对应角色的一把密钥。");
  console.log(
    web
      ? "前线预览 " + origin + "/news"
      : "接口已可用。网页预览请先运行 npm run build:web 再重启。",
  );
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    app.emit("shutdown");
    server.close(() => db.close());
  });
