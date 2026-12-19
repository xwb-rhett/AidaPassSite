import { build } from "esbuild";
import { resolve } from "node:path";

await build({
  absWorkingDir: resolve(import.meta.dirname, ".."),
  entryPoints: {
    index: "src/index.ts",
    cli: "src/cli.ts",
    app: "src/app.ts",
    "ability-bank": "src/modules/assessment/ability-bank.ts",
    database: "src/database/index.ts",
  },
  outdir: "dist",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  // Ship shared validation and data in the bundle. Only runtime packages stay external.
  external: ["express", "better-sqlite3", "sharp"],
  sourcemap: true,
});
