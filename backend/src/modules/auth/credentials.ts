import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";

export function emailAddress(value: unknown) {
  assert(
    typeof value === "string" &&
      value.length <= 254 &&
      /^[^\s@<>\u0000-\u001f]+@[^\s@<>\u0000-\u001f]+\.[^\s@<>\u0000-\u001f]+$/.test(
        value.trim(),
      ),
    "请填写有效邮箱。",
  );
  return value.trim().toLowerCase();
}

export function loginName(value: unknown) {
  assert(
    typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{2,31}$/.test(value),
    "用户名需以英文字母开头，使用 3–32 个字母、数字、下划线或短横线。",
  );
  const name = value.toLowerCase();
  assert(
    !["admin", "administrator", "super_admin", "root", "system"].includes(name),
    "此用户名已保留。",
  );
  return name;
}

let running = 0;
// Bound simultaneous memory-hard operations per worker (32 MiB each).
async function derive(password: string, salt: string) {
  if (running >= 4) throw new HttpError(429, "登录服务繁忙，请稍后重试。");
  running++;
  try {
    return await new Promise<Buffer>((resolve, reject) =>
      scrypt(
        password,
        salt,
        64,
        { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
        (err, key) => (err ? reject(err) : resolve(key)),
      ),
    );
  } finally {
    running--;
  }
}

export async function hashPassword(value: unknown) {
  assert(
    typeof value === "string" &&
      value.length >= 12 &&
      value.length <= 128 &&
      !!value.trim(),
    "请使用 12–128 位密码。",
  );
  const salt = randomBytes(16).toString("hex");
  return (
    "scrypt-v1:" + salt + ":" + (await derive(value, salt)).toString("hex")
  );
}

export async function passwordMatches(value: unknown, encoded?: string | null) {
  if (typeof value !== "string" || value.length > 128) return false;
  const [version, salt, key] = (encoded || "").split(":");
  const actual = await derive(
    value,
    salt || "00000000000000000000000000000000",
  );
  return (
    version === "scrypt-v1" &&
    key?.length === 128 &&
    timingSafeEqual(actual, Buffer.from(key, "hex"))
  );
}

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const newSecret = () =>
  Array.from(randomBytes(32), (n) => alphabet[n & 31]).join("");
const transientKeys = new WeakMap<DB, Buffer>();
export function configuredKey() {
  const key = process.env.AIDAPASS_AUTH_KEY;
  if (key && /^[a-fA-F0-9]{64}$/.test(key)) return Buffer.from(key, "hex");
  throw new HttpError(503, "请在服务端配置 32 字节的 AIDAPASS_AUTH_KEY。");
}

function encryptionKey(db: DB) {
  const key = process.env.AIDAPASS_AUTH_KEY;
  // Only throwaway in-memory instances may use an ephemeral key.
  if (!key && db.memory && process.env.NODE_ENV !== "production") {
    if (!transientKeys.has(db)) transientKeys.set(db, randomBytes(32));
    return transientKeys.get(db)!;
  }
  return configuredKey();
}

export function checkSavedKey(db: DB) {
  const row = db
    .prepare(
      "SELECT id,mfa FROM site_accounts WHERE mfa IS NOT NULL ORDER BY number IS NULL,created_at LIMIT 1",
    )
    .get() as { id: string; mfa: string } | undefined;
  if (row) openSecret(db, row.id, row.mfa);
}

export function sealSecret(db: DB, id: string, secret: string) {
  assert(
    typeof secret === "string" && /^[A-Z2-7]{32}$/.test(secret),
    "验证器密钥格式无效。",
  );
  return sealCredential(db, id, secret);
}

export function sealCredential(db: DB, context: string, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(db), iv);
  cipher.setAAD(Buffer.from(context));
  return Buffer.concat([
    iv,
    cipher.update(secret, "ascii"),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64");
}

function openSecret(db: DB, id: string, encrypted: string) {
  return openCredential(db, id, encrypted, "验证器密钥");
}

export function openCredential(
  db: DB,
  context: string,
  encrypted: string,
  label: string,
) {
  const key = encryptionKey(db);
  const bytes = Buffer.from(encrypted, "base64");
  try {
    const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
    cipher.setAAD(Buffer.from(context));
    cipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([
      cipher.update(bytes.subarray(12, -16)),
      cipher.final(),
    ]).toString("ascii");
  } catch {
    throw new HttpError(503, label + "不可用，请联系站点维护人员。");
  }
}

function totp(secret: string, step: number) {
  const bits = Array.from(secret, (c) =>
    alphabet.indexOf(c).toString(2).padStart(5, "0"),
  ).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((s) => parseInt(s, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", key).update(counter).digest();
  return String(
    (mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
}

export function validateCode(
  db: DB,
  id: string,
  encrypted: string,
  code: unknown,
) {
  assert(
    typeof code === "string" && /^\d{6}$/.test(code),
    "请输入六位动态验证码。",
  );
  const now = Math.floor(Date.now() / 30000);
  const secret = openSecret(db, id, encrypted);
  for (const step of [now, now - 1, now + 1]) {
    if (timingSafeEqual(Buffer.from(totp(secret, step)), Buffer.from(code)))
      return step;
  }
  throw new HttpError(400, "动态验证码不正确或已过期。");
}

// Shared by login and privileged writes. Count failures outside a transaction
// so a rejected role change cannot roll back its own attempt counter.
const failures = new WeakMap<
  DB,
  Map<string, { count: number; until: number }>
>();

export function consumeCode(db: DB, id: string, code: unknown) {
  const encrypted = db
    .prepare("SELECT mfa FROM site_accounts WHERE id=?")
    .pluck()
    .get(id) as string | null;
  assert(encrypted, "请先绑定验证器。");
  const now = Date.now();
  if (!failures.has(db)) failures.set(db, new Map());
  const attempts = failures.get(db)!;
  const previous = attempts.get(id);
  if (previous && previous.until > now && previous.count >= 8)
    throw new HttpError(429, "验证码尝试次数过多，请稍后再试。");
  let step: number;
  try {
    step = validateCode(db, id, encrypted, code);
  } catch (error) {
    if (error instanceof HttpError && error.status === 400) {
      if (previous && previous.until > now) previous.count++;
      else attempts.set(id, { count: 1, until: now + 10 * 60000 });
      if (attempts.size > 2048)
        for (const [key, value] of attempts)
          if (value.until <= now) attempts.delete(key);
    }
    throw error;
  }
  const result = db
    .prepare(
      "UPDATE site_accounts SET mfa_step=? WHERE id=? AND mfa=? AND mfa_step<?",
    )
    .run(step, id, encrypted, step);
  assert(result.changes === 1, "该验证码已使用，请等待下一个验证码。");
  attempts.delete(id);
}
