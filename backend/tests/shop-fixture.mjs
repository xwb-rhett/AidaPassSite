import { randomUUID } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { tsImport } from "tsx/esm/api";

export const { createSandbox } = await tsImport(
  "../src/modules/commerce/sandbox.ts",
  import.meta.url,
);
export async function shopFixture(t, snapshot) {
  let now = Date.parse("2026-12-15T01:00:00Z");
  const db = new Database(snapshot ?? ":memory:");
  const server = createSandbox(db, () => now).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((done) => server.close(done));
    db.close();
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api/shop";
  const sample = {
    items: [{ sku: "demo-z1-black", quantity: 1 }],
    address: {
      recipient: "联调买家",
      phone: "10000000000",
      address: "模拟市测试路一号",
    },
    expectedTotalFen: 19900,
  };
  async function call(
    method,
    path,
    user,
    body,
    status = 200,
    key = randomUUID(),
  ) {
    const response = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(user && { Authorization: "Bearer demo-" + user }),
        ...(key && { "Idempotency-Key": key }),
      },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(
      response.status,
      status,
      method + " " + path + " " + JSON.stringify(data),
    );
    return data;
  }
  const act = (user, id, action, body, status = 200, key) =>
    call("POST", "/orders/" + id + "/" + action, user, body, status, key);
  const order = (changes = {}, key) =>
    call("POST", "/orders", "buyer", { ...sample, ...changes }, 201, key);
  const stock = async (sku = sample.items[0].sku) =>
    (await call("GET", "/products")).items.find((row) => row.sku === sku).stock;
  const pay = async (id) => {
    const result = await act("buyer", id, "payments", {});
    return act("buyer", id, "simulate-payment", {
      paymentId: result.payments.at(-1).id,
      result: "success",
    });
  };
  return {
    base,
    db,
    sample,
    call,
    order,
    act,
    stock,
    pay,
    advance: (ms) => (now += ms),
  };
}
