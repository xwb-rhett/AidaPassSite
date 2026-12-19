import { createHash } from "node:crypto";

export const hash = (s: string) => createHash("sha256").update(s).digest("hex");

export const plainObject = (v: unknown) =>
  !!v && typeof v === "object" && !Array.isArray(v);
