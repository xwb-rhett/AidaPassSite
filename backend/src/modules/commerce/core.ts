import type { DB } from "../../database";
import { HttpError, assert } from "../../middleware/http";
import type { Actor, Order, Role } from "./types";

export type Input = Record<string, unknown>;
export type OrderAction = (
  role: Role,
  suffix: string,
  apply: (
    order: Order,
    body: Input,
    context: {
      now: string;
      releaseStock: () => void;
    },
  ) => void,
) => void;

export function requireState(value: unknown, message: string): asserts value {
  if (!value) throw new HttpError(409, message);
}
export function fields(
  value: unknown,
  allowed: string[],
): asserts value is Input {
  assert(
    value && typeof value === "object" && !Array.isArray(value),
    "请求体应为 JSON 对象。",
  );
  assert(
    Object.keys(value).every((key) => allowed.includes(key)),
    "包含未定义的字段。",
  );
}
export function textField(body: Input, key: string, max: number) {
  const raw = body[key];
  assert(
    typeof raw === "string" &&
      raw.trim().length &&
      raw.length <= max &&
      !/[\u0000-\u001f\u007f]/.test(raw),
    `请检查 ${key}，需填写 1 至 ${max} 个字符。`,
  );
  return raw.trim();
}
export function hasActiveCase(order: Order) {
  return order.afterSales.some((item) =>
    ["requested", "awaiting_return", "return_shipped"].includes(item.status),
  );
}

export function getOrder(db: DB, id: string, actor: Actor | "system"): Order {
  const row = db
    .prepare("SELECT payload, buyer_id FROM shop_orders WHERE id=?")
    .get(id) as { payload: string; buyer_id: string } | undefined;
  if (
    !row ||
    (actor !== "system" &&
      actor.role !== "operator" &&
      row.buyer_id !== actor.id)
  )
    throw new HttpError(404, "订单不存在。");
  return JSON.parse(row.payload);
}

// The aggregate, its stock movements and the retry key are written in one transaction.
export function saveOrder(
  db: DB,
  order: Order,
  actor: Role | "system",
  action: string,
  now: string,
) {
  order.updatedAt = now;
  order.events.push({ actor, action, at: now });
  db.prepare(
    `INSERT INTO shop_orders(id,buyer_id,status,created_at,expires_at,payload)
    VALUES (?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET status=excluded.status,payload=excluded.payload`,
  ).run(
    order.id,
    order.buyerId,
    order.status,
    order.createdAt,
    order.expiresAt,
    JSON.stringify(order),
  );
}

export function releaseStock(db: DB, order: Order) {
  const result = db
    .prepare("UPDATE shop_orders SET released=1 WHERE id=? AND released=0")
    .run(order.id);
  requireState(result.changes === 1, "此订单的库存已释放。");
  for (const line of order.items) {
    const restored = db
      .prepare("UPDATE shop_skus SET stock=stock+? WHERE sku=?")
      .run(line.quantity, line.sku);
    requireState(restored.changes === 1, "对应规格已不存在。");
  }
}
export function closeUnpaid(
  db: DB,
  order: Order,
  status: "cancelled" | "expired",
  now: string,
) {
  requireState(order.status === "pending_payment", "只可关闭待支付订单。");
  for (const payment of order.payments) {
    if (payment.status === "pending") {
      payment.status = "closed";
      payment.settledAt = now;
    }
  }
  order.status = status;
  releaseStock(db, order);
}
export function expireOrders(db: DB, now: string) {
  // Repeat the predicate under the write lock. A later failed pay request must
  // not roll back an expiry that has already released the reservation.
  const due = db.prepare(
    "SELECT id FROM shop_orders WHERE status='pending_payment' AND expires_at<=?",
  );
  if (!due.get(now)) return;
  db.transaction(() => {
    for (const { id } of due.all(now) as { id: string }[]) {
      const order = getOrder(db, id, "system");
      closeUnpaid(db, order, "expired", now);
      saveOrder(db, order, "system", "expire", now);
    }
  }).immediate();
}
