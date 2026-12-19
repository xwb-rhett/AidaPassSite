import {
  accountChange,
  authRequest,
  destinationFor,
  mailLink,
  notifyAccountChange,
  syncCat,
} from "./auth.js?v=2";

const $ = (id) => document.getElementById(id);
const localSignup =
  location.hostname === "127.0.0.1" &&
  document.body.hasAttribute("data-local-signup");
if (localSignup) {
  $("btnSignup").textContent = "注册并完成本机验证";
  for (const link of document.querySelectorAll(
    '[data-go="resend"], [data-go="forgot"]',
  ))
    link.hidden = true;
}
const params = new URLSearchParams(location.search);
const forgot = !localSignup && params.get("reset") === "1";
const reauth = params.get("reauth") === "1";
const destination = destinationFor(params.get("next"), location.origin, forgot);
const forms = Object.fromEntries(
  Array.from(document.forms, (form) => [form.dataset.view, form]),
);
const title = {
  login: "登录",
  signup: "注册",
  verify: "验证邮箱",
  resend: "重发验证邮件",
  forgot: "找回密码",
  reset: "重置密码",
  signedIn: "已登录",
};
const subtitle = {
  signup: localSignup ? "仅限本机，不发送邮件。请使用测试密码。" : "",
  login:
    destination === "/compute"
      ? "登录后，回到能量仓确认连接本机的算力猫。"
      : "",
  verify: "验证完成后，即可用用户名或邮箱登录。",
  forgot: "我们会向注册邮箱发送重置链接。",
};

let view = "login";
let token = "";
let accountId = "";
let busy = false;
let generation = 0;

function message(text, kind = "error") {
  const status = forms[view].querySelector(".msg");
  status.dataset.kind = kind;
  status.textContent = text;
}

function requireCode(required) {
  $("codeField").hidden = !required;
  $("loginCode").disabled = !required;
  $("loginCode").value = "";
  $("btnLogin").textContent = required ? "验证并登录" : "登录";
}

function show(next, focus = true) {
  generation++;
  if (next !== "verify" && next !== "reset") token = "";
  if (next !== "signedIn") {
    $("whoName").textContent = $("whoMail").textContent = accountId = "";
  }
  if (view !== next) {
    forms[view].querySelectorAll('input[type="password"]').forEach((input) => {
      input.value = "";
    });
    requireCode(false);
  }
  view = next;
  for (const key of Object.keys(forms)) forms[key].hidden = key !== view;
  $("tabs").hidden = view !== "login" && view !== "signup";
  $("tabLogin").setAttribute("aria-pressed", String(view === "login"));
  $("tabSignup").setAttribute("aria-pressed", String(view === "signup"));
  $("pageTitle").textContent = title[view];
  $("pageSub").textContent = subtitle[view] || "";
  document.title = title[view] + " · AidaPass";
  message("");
  if (focus) forms[view].querySelector("input, button, a")?.focus();
}

function enterLogin(text) {
  show("login", false);
  message(text, "ok");
  focusField($("loginEmail").value ? $("loginPassword") : $("loginEmail"));
}

function focusField(input) {
  // Wait until the submit handler unlocks the inputs before focusing on mobile.
  requestAnimationFrame(() => input.focus());
}

function invalid(input, reason) {
  message(reason);
  focusField(input);
}

function lock(submitting) {
  busy = submitting;
  for (const button of document.querySelectorAll("button"))
    button.disabled = busy;
  for (const input of document.querySelectorAll("input")) input.readOnly = busy;
}

async function restoreSession() {
  show(localSignup && params.get("signup") === "1" ? "signup" : "login", false);
  const request = generation;
  try {
    const { user } = await authRequest("session");
    if (request !== generation || !user) return;
    void syncCat(user.id);
    if (destination !== "/") return location.replace(destination);
    accountId = user.id;
    $("whoName").textContent = user.name || user.username;
    $("whoMail").textContent = user.email;
    show("signedIn", false);
  } catch (error) {
    if (request === generation) message(error.message);
  }
}

function start() {
  // Strip one-time links before any asynchronous work. Only submit them on
  // explicit confirmation, so opening a preview cannot consume a link.
  const fragment = location.hash;
  if (fragment)
    history.replaceState(null, "", location.pathname + location.search);
  const link = mailLink(fragment);
  if (link) {
    token = link.token;
    show(link.action, false);
  } else if (/^#(verify|reset)/.test(fragment)) {
    show(fragment.startsWith("#reset") ? "forgot" : "resend", false);
    message("链接不完整，请重新发送邮件。");
  } else if (forgot || reauth) show(forgot ? "forgot" : "login", false);
  else void restoreSession();
}

async function submit() {
  if (view === "login") {
    const login = $("loginEmail").value.trim();
    if (!login) return invalid($("loginEmail"), "请输入用户名或邮箱。");
    const data = await authRequest("login", {
      login,
      password: $("loginPassword").value,
      ...($("loginCode").disabled ? {} : { code: $("loginCode").value }),
    });
    if (data.mfaRequired) {
      message("");
      requireCode(true);
      focusField($("loginCode"));
      return;
    }
    $("loginPassword").value = "";
    requireCode(false);
    notifyAccountChange();
    await syncCat(data.user.id);
    location.replace(destination);
  } else if (view === "signedIn") {
    await authRequest("logout", {}, accountId);
    notifyAccountChange();
    await syncCat("");
    forms.login.reset();
    enterLogin("已退出登录。");
  } else if (view === "signup" || view === "reset") {
    const username = $("signupUsername").value.trim();
    if (view === "signup" && !/^[A-Za-z][A-Za-z0-9_-]{2,31}$/.test(username))
      return invalid($("signupUsername"), "请按要求填写用户名。");
    const field = view === "signup" ? $("signupPassword") : $("resetPassword");
    if (
      !field.value.trim() ||
      field.value.length < 12 ||
      field.value.length > 128
    )
      return invalid(field, "密码需要 12–128 位。");
    if (view === "reset") {
      await authRequest("reset", { token, newPassword: field.value });
      notifyAccountChange();
      enterLogin("密码已重置，请使用新密码登录。");
    } else {
      const email = $("signupEmail").value.trim();
      await authRequest("register", { username, email, password: field.value });
      $("loginEmail").value = email;
      $("resendEmail").value = email;
      enterLogin(
        localSignup
          ? "新账号已完成本机验证，请登录。已注册的邮箱请使用原密码。"
          : "新用户请查收验证邮件。已注册的邮箱可直接登录或找回密码。",
      );
    }
  } else if (view === "verify") {
    await authRequest("verify", { token });
    enterLogin("邮箱已验证，请登录。");
  } else {
    const field = view === "forgot" ? $("resetEmail") : $("resendEmail");
    await authRequest(view, { email: field.value.trim() });
    message(
      view === "forgot"
        ? "若邮箱已注册，请查收重置邮件。"
        : "若邮箱尚待验证，请查收验证邮件。",
      "ok",
    );
  }
}

for (const form of document.forms) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || form !== forms[view]) return;
    generation++;
    lock(true);
    message("处理中…", "info");
    try {
      await submit();
    } catch (error) {
      if (view === "login" && !$("loginCode").disabled) {
        $("loginCode").value = "";
        focusField($("loginCode"));
      }
      message(error.message);
    } finally {
      lock(false);
    }
  });
}

for (const button of document.querySelectorAll("[data-go]")) {
  button.addEventListener("click", () => {
    const next = button.dataset.go;
    if (next === view) return;
    if (next === "forgot" || next === "resend") {
      const email = $(
        view === "signup" ? "signupEmail" : "loginEmail",
      ).value.trim();
      if (email.includes("@"))
        $(next === "forgot" ? "resetEmail" : "resendEmail").value = email;
    }
    show(next);
  });
}
for (const field of [$("loginEmail"), $("loginPassword")]) {
  field.addEventListener("input", () => {
    generation++;
    if (!$("loginCode").disabled) requireCode(false);
    message("");
  });
}
window.addEventListener("storage", (event) => {
  if (
    !busy &&
    view === "signedIn" &&
    (event.key === accountChange || event.key === null)
  )
    void restoreSession();
});
window.addEventListener("pagehide", () => {
  generation++;
  token = "";
  forms.login.reset();
  forms.signup.reset();
  forms.reset.reset();
  requireCode(false);
  $("whoName").textContent = $("whoMail").textContent = accountId = "";
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) start();
});
// A new email link may open over a pending submission in this same tab.
window.addEventListener("hashchange", () => location.reload());
lock(false);
start();
