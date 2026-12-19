import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { createRequire } from "node:module";
const children = [];
function start(workspace, args) {
  const child = spawn(process.execPath, args, {
    cwd: resolve(import.meta.dirname, "..", workspace),
    stdio: "inherit",
    env: process.env,
  });
  children.push(child);
  child.on("exit", (code) => {
    if (code) {
      children.forEach((p) => p.kill());
      process.exitCode = code;
    }
  });
}
const web = createRequire(new URL("../frontend/package.json", import.meta.url));
start("backend", ["--watch", "--import", "tsx", "src/index.ts"]);
start("frontend", [
  resolve(web.resolve("vite/package.json"), "../bin/vite.js"),
]);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    children.forEach((p) => p.kill());
    process.exit();
  });
