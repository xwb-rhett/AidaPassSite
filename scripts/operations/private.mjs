// Local-only administrator testing. Never import demo identities or production secrets.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import express from "express";
import { createApp } from "../../backend/dist/app.js";
import { openDatabase } from "../../backend/dist/database.js";
import { sandboxCookies } from "../sandbox-cookies.mjs";

const root = resolve(import.meta.dirname, "../..");
const dist = join(root, "frontend/dist");
const home = join(root, "data/operations-private");
const port = 3167;
const host = "127.0.0.1";
const origin = "http://" + host + ":" + port;
const login = origin + "/login.html?next=operations";

// Old bookmarks can only navigate to the fixed login page. Never proxy
// demo credentials, query strings, request bodies or API requests.
export function managementEntry() {
  const app = express();
  app.disable("x-powered-by");
  app.get(["/", "/__demo", "/login.html", "/operations"], (req, res) => {
    if (req.get("host") !== host + ":3147") return res.sendStatus(403);
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    res.redirect(303, login);
  });
  return app;
}

// Only the current Windows profile can unwrap this instance's random key.
// The plain key travels through a pipe, never argv, the console or a file.
function localKey() {
  if (process.platform !== "win32")
    throw new Error("本机管理员测试站需要 Windows 用户密钥保护。");
  const powershell = join(
    process.env.SystemRoot,
    "System32/WindowsPowerShell/v1.0/powershell.exe",
  );
  const script = [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Security",
    "$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser",
    "$file=Join-Path (Get-Location) 'local.dpapi'",
    "if (-not [IO.File]::Exists($file)) {",
    "if (Test-Path -LiteralPath 'site.sqlite') {throw 'Missing local.dpapi'}",
    "$key=New-Object byte[] 32",
    "[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($key)",
    "$protected=[Security.Cryptography.ProtectedData]::Protect($key,$null,$scope)",
    "$out=[IO.File]::Open($file,'CreateNew','Write','None')",
    "try {$out.Write($protected,0,$protected.Length)} finally {$out.Dispose()}",
    "}",
    "$value=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$null,$scope)",
    "[Console]::Write([BitConverter]::ToString($value).Replace('-',''))",
  ].join("\n");
  const key = execFileSync(
    powershell,
    ["-NoProfile", "-NonInteractive", "-Command", script],
    {
      windowsHide: true,
      cwd: home,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new Error("无法读取本机测试站密钥。");
  return key;
}

function initialize() {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error("请在本机交互终端运行 npm run ops:private:init。");
  console.log("AidaPass · 本机管理员初始化（仅限 3167）");
  console.log("请设置独立密码并准备手机验证器。这里不需要模型 API Key。");
  const result = spawnSync(
    process.execPath,
    [join(root, "backend/dist/cli.js"), "init-owner"],
    { stdio: "inherit" },
  );
  if (result.status !== 0)
    throw new Error("未完成初始化，请核对提示后重新操作。");
  console.log("请使用 admin、刚设置的密码和下一组动态码登录", login);
}

export function privateApp(db, uploadDir) {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    const navigation =
      req.method === "GET" &&
      req.get("sec-fetch-mode") === "navigate" &&
      !req.path.startsWith("/api/");
    if (
      req.get("host") !== host + ":" + port ||
      (req.get("origin") && req.get("origin") !== origin) ||
      (!navigation &&
        ["cross-site", "same-site"].includes(req.get("sec-fetch-site")))
    )
      return res.sendStatus(403);
    res.set({
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    next();
  });
  app.post("/api/auth/register", (_req, res) =>
    res.status(403).json({ error: "本机管理员测试站不开放注册。" }),
  );
  const api = createApp(db, { origin, uploadDir });
  app.once("shutdown", () => api.emit("shutdown"));
  app.use(sandboxCookies(port, "private"), api);
  app.get("/__demo", (_req, res) => res.redirect(login));
  app.get("/login.html", (_req, res) => {
    const ready = db
      .prepare("SELECT 1 FROM site_accounts WHERE number='000000'")
      .get();
    const hint = ready
      ? "运营后台 · 请使用管理员密码和验证器登录"
      : "首次登录前，请在本机初始化窗口设置密码并绑定验证器。窗口已关闭时，在项目目录运行 npm run ops:private:init。";
    const html = readFileSync(join(dist, "login.html"), "utf8")
      .replace('id="tabSignup"', 'id="tabSignup" hidden disabled')
      .replace('id="loginEmail"', 'id="loginEmail" value="admin"');
    res
      .type("html")
      .send(
        html.replace(
          '<main class="card">',
          '<main class="card"><p style="padding:18px 24px 0;color:var(--cobalt);font-size:14px">' +
            hint +
            "</p>",
        ),
      );
  });
  app.use(express.static(dist, { index: false }));
  app.get("*", (_req, res) => res.sendFile(join(dist, "index.html")));
  return app;
}

if (import.meta.main) {
  mkdirSync(home, { recursive: true });
  for (const key of Object.keys(process.env)) {
    if (/^(?:AI_|EMAIL_|AGENT_|ARTICLE_ROLES)/i.test(key))
      delete process.env[key];
  }
  process.env.AIDAPASS_AUTH_KEY = localKey();
  process.env.DATABASE_PATH = join(home, "site.sqlite");
  if (process.argv[2] === "init") {
    try {
      initialize();
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
    if (process.stdout.isTTY && process.stdin.isTTY) {
      const terminal = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      await terminal.question("请妥善保管验证器和恢复信息，按回车关闭窗口。");
      terminal.close();
    }
  } else {
    if (!existsSync(join(dist, "index.html")))
      throw new Error("请先运行 npm run build:web。");
    const db = openDatabase(process.env.DATABASE_PATH);
    const app = privateApp(db, join(home, "uploads"));
    let entry;
    const server = app.listen(port, host, () => {
      entry = managementEntry().listen(3147, host);
      entry.on("error", () =>
        console.warn("3147 入口不可用，请直接打开", login),
      );
      console.log("本机管理员测试站", login);
      if (
        !db.prepare("SELECT 1 FROM site_accounts WHERE number='000000'").get()
      )
        console.log("首次使用请在另一个终端运行 npm run ops:private:init。");
    });
    for (const signal of ["SIGINT", "SIGTERM"])
      process.once(signal, () => {
        entry?.close();
        app.emit("shutdown");
        server.close(() => db.close());
      });
  }
}
