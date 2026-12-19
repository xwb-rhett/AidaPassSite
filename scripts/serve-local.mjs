import express from "express";
import { resolve } from "node:path";
import { openDatabase } from "../backend/dist/database.js";
import { createApp } from "../backend/dist/app.js";
const db = openDatabase(
  resolve(process.env.DATABASE_PATH || "backend/data/aidapass.sqlite"),
);
const app = createApp(db, {
  origin: "http://localhost:3000",
  uploadDir: resolve(process.env.UPLOAD_DIR || "backend/data/uploads"),
});
app.use(express.static(resolve("frontend/dist")));
app.get("*", (_req, res) => res.sendFile(resolve("frontend/dist/index.html")));
const server = app.listen(3000, "127.0.0.1", () =>
  console.log("Local service ready: http://localhost:3000"),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    app.emit("shutdown");
    server.close(() => {
      db.close();
      process.exit();
    });
  });
