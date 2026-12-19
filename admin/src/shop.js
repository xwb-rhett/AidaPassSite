const $ = (id) => document.getElementById(id);
const stages = {
  pending_payment: "待支付",
  paid: "待发货",
  shipped: "已发货",
  completed: "已完成",
  cancelled: "已取消",
  expired: "超时关闭",
  refunded: "已退款",
  requested: "待审核",
  awaiting_return: "待寄回",
  return_shipped: "退货在途",
  rejected: "已驳回",
};
const labels = {
  create: "创建订单",
  cancel: "取消订单",
  expire: "超时关闭",
  payments: "发起支付",
  "simulate-payment": "模拟支付结果",
  shipment: "录入运单",
  "confirm-receipt": "确认收货",
  "after-sales": "申请售后",
  "after-sales/review": "审核售后",
  "after-sales/return": "寄回商品",
  "after-sales/receive": "签收并退款",
};
const roles = { buyer: "买家", operator: "运营", system: "系统" };
const money = (n) => "¥" + (n / 100).toFixed(2);
const date = (t) =>
  new Date(t).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
const active = (order) =>
  order.afterSales.find((c) =>
    ["requested", "awaiting_return", "return_shipped"].includes(c.status),
  );
const status = (order) => stages[active(order)?.status || order.status];

let products = [],
  orders = [],
  current = null,
  role = "buyer",
  working = false;
const attempts = new Map();
// Retain an unacknowledged checkout across a tab reload without storing addresses.
async function checkoutKey(payload) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(payload),
  );
  return (
    "shop:checkout:" + btoa(String.fromCharCode(...new Uint8Array(digest)))
  );
}
async function api(path, body, actor = "buyer") {
  const headers = { Authorization: "Bearer demo-" + actor };
  const payload = JSON.stringify([path, body, actor]);
  const checkout = path === "/orders" && !!body;
  const key = checkout ? await checkoutKey(payload) : payload;
  const mutation = body && path !== "/quote";
  if (body) headers["Content-Type"] = "application/json";
  if (mutation) {
    if (!attempts.has(key)) {
      let id = crypto.randomUUID();
      if (checkout) {
        try {
          id = sessionStorage.getItem(key) || id;
          sessionStorage.setItem(key, id);
        } catch {
          // Storage blocked. In-memory retries still use the same request key.
        }
      }
      attempts.set(key, id);
    }
    headers["Idempotency-Key"] = attempts.get(key);
  }
  const res = await fetch("/api/shop" + path, {
    method: body ? "POST" : "GET",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  if (mutation && res.status < 500) {
    attempts.delete(key);
    if (checkout) {
      try {
        sessionStorage.removeItem(key);
      } catch {
        // The tab has blocked storage.
      }
    }
  }
  if (!res.ok) throw new Error(data.error || "接口返回错误，请刷新订单。");
  return data;
}
function el(tag, css, ...parts) {
  const node = document.createElement(tag);
  node.className = css;
  node.append(...parts);
  return node;
}
const row = (...parts) => el("div", "row", ...parts);
const stack = (...parts) => el("div", "stack", ...parts);
const p = (text) => el("p", "", text);
const strong = (text) => el("strong", "", text);
function button(name, run, css = "") {
  const node = el("button", css, name);
  node.type = "button";
  node.onclick = run;
  return node;
}
function field(label, value, options = {}) {
  const input = Object.assign(el("input", ""), {
    value,
    required: true,
    maxLength: 300,
    ...options,
  });
  return { input, node: el("label", "", label, input) };
}
function form(title, content, submit, run, extra) {
  const action = el("button", "primary", submit);
  const panel = el(
    "form",
    "",
    el("h3", "", title),
    content,
    el("div", "actions", action, ...(extra ? [extra] : [])),
  );
  panel.autocomplete = "off";
  panel.onsubmit = (e) => {
    e.preventDefault();
    run();
  };
  return panel;
}
function clearMessages() {
  $("alert").hidden = true;
  $("notice").textContent = "";
}
function showError(error) {
  $("alert").textContent =
    error instanceof TypeError || error instanceof DOMException
      ? "未收到本机服务的完整响应。请先刷新订单核对结果，或用相同内容重试。"
      : error.message;
  $("alert").hidden = false;
  $("alert").scrollIntoView({ block: "nearest" });
}
async function run(job) {
  if (working) return;
  working = true;
  document.querySelector("main").inert = true;
  clearMessages();
  try {
    await job();
  } catch (e) {
    showError(e);
  } finally {
    document.querySelector("main").inert = false;
    working = false;
  }
}
function price(quote) {
  return el(
    "div",
    "price",
    el("div", "line", p("商品合计"), money(quote.subtotalFen)),
    el("div", "line", p("运费"), money(quote.shippingFen)),
    el("div", "line", "测试订单金额", strong(money(quote.totalFen))),
  );
}
function createOrder() {
  const image = el("img", "");
  image.alt = "";
  const select = el("select", "");
  const stock = p("");
  for (const item of products) select.add(new Option(item.name, item.sku));
  const qty = field("数量", "1", { type: "number", min: 1 });
  const name = field("收件人", "测试买家", { maxLength: 40 });
  const phone = field("电话", "10000000000", {
    type: "tel",
    pattern: "1[0-9]{10}",
    title: "请使用以 1 开头的 11 位测试号码",
    maxLength: 11,
  });
  const address = field("收货地址", "测试市测试区演示路 001 号", {
    maxLength: 200,
  });
  const total = el("div", "");
  let request = 0,
    quote;
  const content = stack(
    el("div", "product", image, el("label", "", "测试商品", select), qty.node),
    stock,
    el("div", "field-row", name.node, phone.node),
    address.node,
    total,
  );
  const panel = form("模拟结算", content, "创建测试订单", () =>
    run(async () => {
      if (!quote) return;
      const result = await api("/orders", {
        items: quote.items.map(({ sku, quantity }) => ({ sku, quantity })),
        expectedTotalFen: quote.totalFen,
        address: {
          recipient: name.input.value,
          phone: phone.input.value,
          address: address.input.value,
        },
      });
      accept(
        result,
        result.status === "pending_payment"
          ? "订单已创建，请选择模拟支付结果。"
          : "已找回上次提交的订单，请核对当前状态。",
      );
    }),
  );
  const submit = panel.querySelector("button");
  async function update() {
    const version = ++request;
    quote = null;
    submit.disabled = true;
    const item = products.find((i) => i.sku === select.value);
    if (!item) {
      total.replaceChildren(p("暂无可用商品。"));
      return;
    }
    const src = new URL(item.image, location.origin);
    if (src.origin === location.origin) image.src = src.href;
    stock.textContent =
      item.sku +
      " · 演示单价 " +
      money(item.unitPriceFen) +
      " · 可用库存 " +
      item.stock;
    qty.input.max = Math.min(item.stock, 99);
    if (item.stock === 0) {
      total.replaceChildren(p("该规格已售罄，请选择其他规格。"));
      return;
    }
    if (!qty.input.validity.valid) {
      total.replaceChildren(p("请输入库存范围内的数量。"));
      return;
    }
    total.replaceChildren(p("正在计算金额…"));
    try {
      const next = await api("/quote", {
        items: [{ sku: item.sku, quantity: qty.input.valueAsNumber }],
      });
      if (request !== version) return;
      quote = next;
      total.replaceChildren(price(next));
      submit.disabled = false;
    } catch (e) {
      if (request === version) total.replaceChildren(p(e.message));
    }
  }
  select.onchange = qty.input.oninput = update;
  panel.className = "panel";
  $("detail").replaceChildren(
    el(
      "div",
      "",
      el("h2", "", "新建订单"),
      p("使用虚构信息体验下单、发货与售后。请勿填写真实个人资料。"),
    ),
    panel,
  );
  update();
}
function selectOrder(order) {
  clearMessages();
  current = order;
  const sale = order && active(order);
  role = sale
    ? sale.status === "awaiting_return"
      ? "buyer"
      : "operator"
    : order?.status === "paid"
      ? "operator"
      : "buyer";
  render();
}
function accept(order, notice) {
  orders = [order, ...orders.filter((o) => o.id !== order.id)];
  selectOrder(order);
  $("notice").textContent = notice;
  $("workspace").scrollIntoView({ block: "nearest" });
}
function post(path, body = {}, notice = "操作成功") {
  return run(async () =>
    accept(await api("/orders/" + current.id + "/" + path, body, role), notice),
  );
}
async function pay(result) {
  await run(async () => {
    const path = "/orders/" + current.id + "/";
    let attempt = current.payments.at(-1);
    if (attempt?.status !== "pending") {
      current = await api(path + "payments", {});
      attempt = current.payments.at(-1);
    }
    const order = await api(path + "simulate-payment", {
      paymentId: attempt.id,
      result,
    });
    accept(
      order,
      result === "success"
        ? "模拟支付成功，运营可录入发货运单。"
        : "已模拟支付失败，可重试或取消订单。",
    );
  });
}
function shipment(caseId) {
  const carrier = field("承运商", "测试快递", { maxLength: 48 });
  const tracking = field("运单号", "", {
    maxLength: 64,
    placeholder: "请手动录入运单号",
  });
  const fill = button("填入示例单号", () => {
    tracking.input.value = (caseId ? "RT" : "SF") + Date.now();
  });
  return form(
    caseId ? "寄回商品" : "录入发货信息",
    el("div", "field-row", carrier.node, tracking.node),
    caseId ? "提交退货运单" : "确认发货",
    () =>
      post(
        caseId ? "after-sales/return" : "shipment",
        {
          ...(caseId ? { caseId } : {}),
          carrier: carrier.input.value,
          trackingNo: tracking.input.value,
        },
        caseId
          ? "退货运单已保存，等待运营签收。"
          : "发货运单已保存，等待买家确认收货。",
      ),
    fill,
  );
}
function controls(o) {
  const sale = active(o);
  if (sale) {
    const caseId = sale.id;
    if (sale.status === "awaiting_return") {
      return role === "buyer" ? shipment(caseId) : p("等待买家提交退货运单。");
    }
    if (role === "buyer")
      return p(
        sale.status === "requested"
          ? "等待运营审核售后申请。"
          : "等待运营签收退货并退款。",
      );
    if (sale.status === "requested") {
      const note = field("审核说明（驳回时必填）", "", { required: false });
      const review = (decision) =>
        post(
          "after-sales/review",
          {
            caseId,
            decision,
            ...(note.input.value ? { note: note.input.value } : {}),
          },
          decision === "approve" ? "售后申请已通过。" : "售后申请已驳回。",
        );
      return form(
        "审核售后",
        stack(p("申请原因 · " + sale.reason), note.node),
        sale.kind === "refund_only" ? "通过并全额退款" : "通过并等待寄回",
        () => review("approve"),
        button("驳回", () => review("reject")),
      );
    }
    const receive = (restock) =>
      post(
        "after-sales/receive",
        { caseId, restock },
        "已签收退货并完成模拟退款。",
      );
    return stack(
      strong("签收退货"),
      p(sale.returnShipment.carrier + " · " + sale.returnShipment.trackingNo),
      el(
        "div",
        "actions",
        button("签收退款并入库", () => receive(true), "primary"),
        button("签收退款，不入库", () => receive(false)),
      ),
    );
  }
  if (o.status === "refunded")
    return p("已模拟原路退款 " + money(o.refund.amountFen) + "。");
  if (["expired", "cancelled"].includes(o.status))
    return p("订单已关闭，已释放预留库存。");
  if (role === "operator") {
    if (o.status === "paid") return shipment();
    return p(
      {
        pending_payment: "等待买家付款。",
        shipped: "等待买家确认收货。",
        completed: "订单已完成。买家可发起售后。",
      }[o.status],
    );
  }
  if (o.status === "pending_payment")
    return stack(
      p("请在 " + date(o.expiresAt) + " 前完成模拟支付。"),
      el(
        "div",
        "actions",
        button("模拟支付成功", () => pay("success"), "primary"),
        button("模拟支付失败", () => pay("failure")),
        button(
          "取消订单",
          () => post("cancel", {}, "已取消测试订单。"),
          "text",
        ),
      ),
    );
  const reason = field("售后原因", "测试退订");
  const request = form(
    o.status === "paid" ? "发货前退款" : "整单退货退款",
    reason.node,
    "申请售后",
    () =>
      post(
        "after-sales",
        { reason: reason.input.value },
        "售后申请已提交，等待运营审核。",
      ),
  );
  if (o.status === "shipped")
    return stack(
      el(
        "div",
        "actions",
        button(
          "确认收货",
          () => post("confirm-receipt", {}, "已确认收货。"),
          "primary",
        ),
      ),
      request,
    );
  return request;
}
function info(o) {
  const list = el("dl", "");
  const add = (title, value) =>
    list.append(el("dt", "", title), el("dd", "", value));
  for (const item of o.items) add("商品", item.name + " × " + item.quantity);
  add("收件人", o.address.recipient + " · " + o.address.phone);
  add("地址", o.address.address);
  add(
    "实付",
    money(o.paidAt ? o.totalFen : 0) +
      "（含运费 " +
      money(o.paidAt ? o.shippingFen : 0) +
      "）",
  );
  if (o.shipment)
    add("发货", o.shipment.carrier + " · " + o.shipment.trackingNo);
  for (const c of o.afterSales) {
    add("售后", stages[c.status] + " · " + c.reason);
    if (c.note) add("审核说明", c.note);
    if (c.returnShipment)
      add(
        "退货",
        c.returnShipment.carrier + " · " + c.returnShipment.trackingNo,
      );
    if (c.restocked !== undefined)
      add("库存", c.restocked ? "已回补" : "未回补");
  }
  if (o.refund) add("已退款", money(o.refund.amountFen));
  const events = el("ol", "events");
  let paymentIndex = 0;
  for (const event of o.events) {
    let action = labels[event.action] || event.action;
    if (event.action === "simulate-payment") {
      action =
        o.payments[paymentIndex++]?.status === "succeeded"
          ? "模拟支付成功"
          : "模拟支付失败";
    }
    events.prepend(
      el(
        "li",
        "",
        el("small", "", roles[event.actor]),
        action,
        el("time", "", date(event.at)),
      ),
    );
  }
  return el(
    "div",
    "grid",
    el("section", "", el("h3", "", "订单明细"), list),
    el("section", "", el("h3", "", "操作记录"), events),
  );
}
function detail(o) {
  const switches = el("div", "tabs");
  for (const r of ["buyer", "operator"]) {
    const tab = button("测试" + roles[r], () => {
      role = r;
      clearMessages();
      detail(o);
    });
    tab.setAttribute("aria-pressed", String(role === r));
    switches.append(tab);
  }
  const steps =
    active(o) || o.refund
      ? [
          "requested",
          ...(o.afterSales.at(-1).kind === "refund_only"
            ? []
            : ["awaiting_return", "return_shipped"]),
          "refunded",
        ]
      : ["cancelled", "expired"].includes(o.status)
        ? ["pending_payment", o.status]
        : ["pending_payment", "paid", "shipped", "completed"];
  const index = steps.indexOf(active(o)?.status || o.status);
  const progress = el(
    "ol",
    "steps",
    ...steps.map((s, i) => el("li", i <= index ? "done" : "", stages[s])),
  );
  $("detail").replaceChildren(
    el(
      "div",
      "row lead",
      el(
        "div",
        "",
        el("h2", "", status(o) + " · " + money(o.totalFen)),
        p("订单号 " + o.id),
      ),
      switches,
    ),
    progress,
    el("div", "panel", controls(o)),
    info(o),
  );
}
function render() {
  const list = $("orders");
  list.replaceChildren();
  if (!orders.length) list.append(p("创建第一笔订单后，可在这里切换。"));
  for (const order of orders) {
    const item = button("", () => selectOrder(order));
    if (order.id === current?.id) item.setAttribute("aria-current", "true");
    item.append(
      row(el("span", "", status(order)), el("span", "", money(order.totalFen))),
      row(
        el("small", "", "#" + order.id.slice(-8)),
        el("time", "", date(order.createdAt)),
      ),
    );
    list.append(item);
  }
  if (current) detail(current);
  else createOrder();
}
function reload(create = false) {
  return run(async () => {
    const [catalog, history] = await Promise.all([
      api("/products"),
      api("/orders"),
    ]);
    products = catalog.items;
    orders = history.items;
    selectOrder(
      create
        ? null
        : orders.find((item) => item.id === current?.id) || orders[0],
    );
  });
}
$("new").onclick = () => reload(true);
$("refresh").onclick = () => reload();
reload();
