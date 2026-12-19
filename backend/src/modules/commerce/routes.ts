import { createHash } from "node:crypto";
import { Router, type Request } from "express";
import type { DB } from "../../database";
import { HttpError, assert } from "../../middleware/http";
import type { Actor, Role, Order } from "./types";
import { createOrder, productFields, quote } from "./catalog";
import {
  closeUnpaid,
  expireOrders,
  fields,
  getOrder,
  releaseStock,
  requireState,
  saveOrder,
  type OrderAction,
} from "./core";
import { registerFulfillment } from "./fulfillment";
import { registerAfterSales } from "./afterSales";

// Object key order is irrelevant to a retry. Keep array order intact.
function fingerprint(action: string, id: string, body: unknown) {
  const normalized = JSON.stringify([action, id, body], (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  );
  return createHash("sha256").update(normalized).digest("hex");
}

export function shopRoutes(
  db: DB,
  identify: (req: Request) => Actor,
  clock: () => number,
) {
  const router = Router();
  function actor(req: Request, role?: Role) {
    const user = identify(req);
    if (role && user.role !== role)
      throw new HttpError(403, "当前身份不能执行此操作。");
    return user;
  }
  router.use((_req, res, next) => {
    const now = new Date(clock()).toISOString();
    expireOrders(db, now);
    res.locals.now = now;
    next();
  });
  router.get("/products", (_req, res) => {
    res.json({ items: db.prepare(productFields + " ORDER BY sku").all() });
  });
  router.post("/quote", (req, res) => {
    actor(req, "buyer");
    fields(req.body, ["items"]);
    res.json(quote(db, req.body.items));
  });
  router.get("/orders", (req, res) => {
    const user = actor(req);
    const limit = Number(req.query.limit ?? 50),
      offset = Number(req.query.offset ?? 0);
    assert(
      Number.isInteger(limit) &&
        limit >= 1 &&
        limit <= 100 &&
        Number.isSafeInteger(offset) &&
        offset >= 0,
      "订单分页参数有误。",
    );
    const owner = user.role === "operator" ? null : user.id;
    const rows = db
      .prepare(
        `SELECT payload FROM shop_orders WHERE (? IS NULL OR buyer_id=?)
      ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`,
      )
      .pluck()
      .all(owner, owner, limit, offset) as string[];
    res.json({ items: rows.map((row) => JSON.parse(row)) });
  });
  router.get("/orders/:id", (req, res) => {
    res.json(getOrder(db, req.params.id, actor(req)));
  });

  function command(
    role: Role,
    action: string,
    apply?: Parameters<OrderAction>[2],
  ) {
    const path = apply ? "/orders/:id/" + action : "/orders";
    router.post(path, (req, res) => {
      const user = actor(req, role);
      const key = req.get("Idempotency-Key");
      assert(
        key && /^[A-Za-z0-9._:-]{1,96}$/.test(key),
        "请提供有效的 Idempotency-Key。",
      );
      const now: string = res.locals.now;
      const id = req.params.id ?? "";
      const hash = fingerprint(action, id, req.body);
      const result = db
        .transaction((): Order => {
          const previous = db
            .prepare(
              "SELECT fingerprint,order_id FROM shop_retries WHERE actor_id=? AND request_key=?",
            )
            .get(user.id, key) as
            { fingerprint: string; order_id: string } | undefined;
          if (previous) {
            requireState(
              previous.fingerprint === hash,
              "同一幂等键不可用于其他操作或内容。",
            );
            return getOrder(db, previous.order_id, user);
          }
          const order = apply
            ? getOrder(db, id, user)
            : createOrder(db, user, req.body, now);
          if (apply) {
            const before = JSON.stringify(order);
            apply(order, req.body, {
              now,
              releaseStock: () => releaseStock(db, order),
            });
            if (before !== JSON.stringify(order))
              saveOrder(db, order, role, action, now);
          } else {
            saveOrder(db, order, role, action, now);
          }
          db.prepare(
            "INSERT INTO shop_retries(actor_id,request_key,fingerprint,order_id) VALUES(?,?,?,?)",
          ).run(user.id, key, hash, order.id);
          return order;
        })
        .immediate();
      res.status(apply ? 200 : 201).json(result);
    });
  }
  command("buyer", "create");
  command("buyer", "cancel", (order, body, ctx) => {
    fields(body, []);
    closeUnpaid(db, order, "cancelled", ctx.now);
  });
  registerFulfillment(command);
  registerAfterSales(command);
  return router;
}
