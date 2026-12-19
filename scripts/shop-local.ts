import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import Database from "better-sqlite3";
import { createSandbox } from "../backend/src/modules/commerce/sandbox";
import { expireOrders } from "../backend/src/modules/commerce/core";

if (process.env.NODE_ENV === "production") throw new Error("仅限本机调试。");
const port = Number(process.env.SHOP_PORT || "3117");
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("SHOP_PORT 无效。");
mkdirSync("data", { recursive: true, mode: 0o700 });
const db = new Database("data/shop-sandbox.sqlite");
const app = createSandbox(db, Date.now, {
  consoleDir: resolve(import.meta.dirname, "../admin/dist"),
  imageDir: resolve(
    import.meta.dirname,
    "../frontend/public/assets/products/cybersight-z1",
  ),
});
const server = app.listen(port, "127.0.0.1", () => {
  console.log(
    `AidaPass 装备交易联调 http://127.0.0.1:${port}/ · 仅供测试，没有真实支付与物流`,
  );
});
const timer = setInterval(
  () => expireOrders(db, new Date().toISOString()),
  60_000,
);
timer.unref();
for (const event of ["SIGINT", "SIGTERM"] as const)
  process.once(event, () => {
    clearInterval(timer);
    server.close(() => db.close());
  });
