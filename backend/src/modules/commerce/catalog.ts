import { randomUUID } from "node:crypto";
import type { DB } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { fields, textField, requireState, type Input } from "./core";
import type { Actor, Order, Quote } from "./types";

export const defaultSku = "demo-z1-black";
export const productImages = {
  "black-angle.jpg": "/shop-images/black-angle.jpg",
  "white-side.jpg": "/shop-images/white-side.jpg",
};

// Fixtures belong exclusively to the local shop database. Never seed the live gear catalog.
export function initSandbox(db: DB) {
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS shop_skus(
        sku TEXT PRIMARY KEY, name TEXT NOT NULL, image TEXT NOT NULL,
        price_fen INTEGER NOT NULL CHECK(price_fen>0), stock INTEGER NOT NULL CHECK(stock>=0)
      );
      CREATE TABLE IF NOT EXISTS shop_orders(
        id TEXT PRIMARY KEY, buyer_id TEXT NOT NULL, status TEXT NOT NULL,
        created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
        released INTEGER NOT NULL DEFAULT 0 CHECK(released IN (0,1)), payload TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS shop_buyer ON shop_orders(buyer_id,created_at DESC);
      CREATE INDEX IF NOT EXISTS shop_expiry ON shop_orders(status,expires_at);
      CREATE TABLE IF NOT EXISTS shop_retries(
        actor_id TEXT NOT NULL, request_key TEXT NOT NULL, fingerprint TEXT NOT NULL,
        order_id TEXT NOT NULL REFERENCES shop_orders(id),
        PRIMARY KEY(actor_id,request_key)
      );
    `);
    const insert = db.prepare(
      "INSERT INTO shop_skus VALUES(?,?,?,?,?) ON CONFLICT(sku) DO NOTHING",
    );
    insert.run(
      defaultSku,
      "CYBERSIGHT Z1 · 黑色（测试）",
      productImages["black-angle.jpg"],
      19900,
      20,
    );
    insert.run(
      "demo-z1-white",
      "CYBERSIGHT Z1 · 白色（测试）",
      productImages["white-side.jpg"],
      20900,
      15,
    );
  })();
}
export const productFields =
  "SELECT sku,name,image,price_fen AS unitPriceFen,stock FROM shop_skus";
export function quote(db: DB, input: unknown): Quote {
  assert(
    Array.isArray(input) && input.length >= 1 && input.length <= 20,
    "请选择 1 至 20 个商品规格。",
  );
  const skus = new Set<string>();
  const items = input.map((row) => {
    fields(row, ["sku", "quantity"]);
    const sku = textField(row, "sku", 80);
    assert(!skus.has(sku), "请合并相同规格的商品。");
    skus.add(sku);
    const quantity = row.quantity;
    assert(
      typeof quantity === "number" &&
        Number.isInteger(quantity) &&
        quantity > 0 &&
        quantity <= 99,
      "每种规格数量为 1 至 99 件。",
    );
    const product = db.prepare(productFields + " WHERE sku=?").get(sku) as
      { name: string; unitPriceFen: number; stock: number } | undefined;
    if (!product) throw new HttpError(404, "找不到对应商品规格。");
    requireState(product.stock >= quantity, "该规格库存不足。");
    return {
      sku,
      name: product.name,
      unitPriceFen: product.unitPriceFen,
      quantity,
    };
  });
  const subtotalFen = items.reduce(
    (total, item) => total + item.quantity * item.unitPriceFen,
    0,
  );
  const shippingFen = 0;
  return {
    items,
    subtotalFen,
    shippingFen,
    totalFen: subtotalFen + shippingFen,
    currency: "CNY",
  };
}
export function createOrder(
  db: DB,
  buyer: Actor,
  body: Input,
  now: string,
): Order {
  fields(body, ["items", "address", "expectedTotalFen"]);
  const total = quote(db, body.items);
  assert(
    Number.isSafeInteger(body.expectedTotalFen),
    "请先试算并确认订单金额。",
  );
  requireState(
    total.totalFen === body.expectedTotalFen,
    "价格发生变化，请重新试算。",
  );
  fields(body.address, ["recipient", "phone", "address"]);
  const address = {
    recipient: textField(body.address, "recipient", 40),
    phone: textField(body.address, "phone", 11),
    address: textField(body.address, "address", 200),
  };
  assert(/^1\d{10}$/.test(address.phone), "请填写 11 位测试手机号。");
  for (const item of total.items) {
    const result = db
      .prepare("UPDATE shop_skus SET stock=stock-? WHERE sku=? AND stock>=?")
      .run(item.quantity, item.sku, item.quantity);
    requireState(result.changes === 1, "库存不足，请刷新后重试。");
  }
  return {
    ...total,
    id: randomUUID(),
    buyerId: buyer.id,
    address,
    createdAt: now,
    updatedAt: now,
    expiresAt: new Date(Date.parse(now) + 30 * 60 * 1000).toISOString(),
    status: "pending_payment",
    payments: [],
    afterSales: [],
    events: [],
  };
}
