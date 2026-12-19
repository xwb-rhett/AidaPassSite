import { openDatabase } from "./database";
import { createApp, configuredAlertSender, configuredModel } from "./app";
import { configuredKey, checkSavedKey } from "./modules/auth/credentials";
import { resolve } from "node:path";
const production = process.env.NODE_ENV === "production";
const origin =
  process.env.APP_ORIGIN || (production ? "" : "http://localhost:3000");
if (!origin || (production && !origin.startsWith("https://")))
  throw new Error("Production APP_ORIGIN must be an https origin.");
if (production) configuredKey();
const sendAgentAlert = configuredAlertSender();
const aiModel = configuredModel();
const db = openDatabase(
  resolve(process.env.DATABASE_PATH || "data/aidapass.sqlite"),
);
if (production) checkSavedKey(db);
const app = createApp(db, {
  origin,
  production,
  sendAgentAlert,
  aiModel,
  agentApi: process.env.AGENT_API_ENABLED === "1",
  uploadDir: resolve(process.env.UPLOAD_DIR || "data/uploads"),
});
const server = app.listen(
  Number(process.env.PORT || 3001),
  process.env.HOST || "127.0.0.1",
  () => console.log("AidaPass API ready"),
);
let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  app.emit("shutdown");
  server.close(() => {
    db.close();
    process.exit(0);
  });
  server.closeIdleConnections();
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
