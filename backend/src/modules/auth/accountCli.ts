import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import type { DB } from "../../database";
import { assert } from "../../middleware/http";
import { bootstrapOwner, recoverOwner } from "./accountStore";
import {
  checkSavedKey,
  newSecret,
  sealSecret,
  validateCode,
} from "./credentials";
import { inviteProfile } from "./accountMail";

type Input = {
  email: string;
  username: string;
  profileId: string;
  id: string;
  secret: string;
  password: string;
  confirmedStep: number;
};

async function readFields(db: DB, command: string): Promise<Partial<Input>> {
  if (!process.stdin.isTTY) {
    let data = "";
    process.stdin.setEncoding("utf8");
    for await (const part of process.stdin) {
      data += part;
      assert(data.length <= 8192, "输入过长。");
    }
    try {
      const value = JSON.parse(data);
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const { email, username, profileId, id, secret, password } = value;
        return { email, username, profileId, id, secret, password };
      }
    } catch {
      /* Never echo JSON containing passwords. */
    }
    throw new Error("请通过受保护的标准输入提供 JSON 对象。");
  }
  assert(process.stdout.isTTY, "请在本机交互终端初始化。");
  let hidden = false;
  const output = new Writable({
    write(part, _encoding, done) {
      if (!hidden) process.stdout.write(part);
      done();
    },
  });
  const term = createInterface({
    input: process.stdin,
    output,
    terminal: true,
    historySize: 0,
  });
  async function passwordPrompt(label: string) {
    process.stdout.write(label);
    hidden = true;
    try {
      return await term.question("");
    } finally {
      hidden = false;
      process.stdout.write("\n");
    }
  }
  try {
    const email = (await term.question("已核验邮箱 > ")).trim();
    if (command === "invite-profile") {
      const profileId = (await term.question("已核验的原资料 ID > ")).trim();
      const username = (await term.question("新登录用户名 > ")).trim();
      return { email, profileId, username };
    }
    const id =
      command === "recover-owner"
        ? (await term.question("0 号管理员的账号 UUID > ")).trim()
        : undefined;
    const password = await passwordPrompt("新密码（12–128 位） > ");
    assert(
      password === (await passwordPrompt("确认新密码 > ")),
      "两次密码不一致。",
    );
    const secret = newSecret();
    const sealed = sealSecret(db, "setup", secret);
    process.stdout.write(
      "请在手机上打开 Google 身份验证器或 Microsoft Authenticator。\n" +
        "添加账号，选择手动输入设置密钥，账号名填 AidaPass admin，类型选基于时间（TOTP）。\n" +
        "下方 32 位绑定密钥仅本次显示，请勿发给他人。\n" +
        secret +
        "\n保存后，在手机上找到该账号的 6 位数字，每 30 秒刷新一次。\n",
    );
    const confirmedStep = validateCode(
      db,
      "setup",
      sealed,
      (await term.question("输入手机验证器中显示的 6 位动态码 > ")).trim(),
    );
    return { email, password, id, secret, confirmedStep };
  } finally {
    term.close();
  }
}

export async function accountCli(db: DB, command: string) {
  if (command !== "invite-profile") checkSavedKey(db);
  if (
    command === "init-owner" &&
    db.prepare("SELECT 1 FROM site_accounts WHERE number='000000'").get()
  )
    throw new Error("0 号管理员已经初始化。");
  const fields = await readFields(db, command);
  const { email, password, secret, id, confirmedStep } = fields;
  if (command === "invite-profile") {
    const origin = process.env.APP_ORIGIN;
    assert(
      origin &&
        (origin.startsWith("https://") ||
          (process.env.NODE_ENV !== "production" &&
            /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin))),
      "请先核对 APP_ORIGIN。",
    );
    await inviteProfile(db, { origin }, fields);
    console.log("认领链接已发送。收件人设置密码后原资料与文章才会关联。");
    return;
  }
  assert(
    email && password && secret,
    "请提供 email、password 和 32 位 Base32 验证器密钥 secret。",
  );
  if (command === "init-owner") {
    const account = await bootstrapOwner(db, {
      email,
      password,
      secret,
      confirmedStep,
    });
    console.log(
      "0 号管理员 admin 已初始化。请离线保管恢复所需的账号 UUID",
      account.id,
    );
  } else {
    assert(id, "必须提供 0 号管理员原账号 UUID。");
    await recoverOwner(db, { email, password, secret, id, confirmedStep });
    console.log("0 号管理员双重凭证已更换，原有会话与邮件链接已失效。");
  }
}
