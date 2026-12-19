import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { createSandbox, shopFixture } from "./shop-fixture.mjs";

test("quotes use server prices and orders check the amount and all items before reserving stock", async (t) => {
  const { sample, call, order, stock } = await shopFixture(t);
  const [black] = sample.items;
  const white = { sku: "demo-z1-white", quantity: 2 };
  const items = [black, white];
  const preview = (lines, status) =>
    call("POST", "/quote", "buyer", { items: lines }, status, null);
  const quote = await preview(items, 200);
  assert.equal(quote.totalFen, 61700);
  assert.equal(quote.shippingFen, 0);
  assert.equal(await stock(), 20);
  for (const quantity of [0, -1, 1.5, 100, "1"])
    await preview([{ ...black, quantity }], 400);
  await preview([], 400);
  await preview([black, black], 400);
  await preview([{ ...black, unitPriceFen: 1 }], 400);
  await preview([{ ...black, sku: "unknown" }], 404);
  const invalid = (changes, status = 400) =>
    call("POST", "/orders", "buyer", { ...sample, ...changes }, status);
  await invalid({ items }, 409);
  await invalid(
    { items: [black, { ...white, quantity: 16 }], expectedTotalFen: 354300 },
    409,
  );
  await invalid({ address: { ...sample.address, phone: "1" } });
  await invalid({ buyerId: "other" });
  await invalid({ expectedTotalFen: 1 }, 409);
  assert.equal(await stock(), 20);
  assert.equal(await stock(white.sku), 15);
  const created = await order({ items, expectedTotalFen: quote.totalFen });
  assert.deepEqual(created.items, quote.items);
  assert.equal(await stock(), 19);
  assert.equal(await stock(white.sku), 13);
});

test("only one buyer gets the last unit and cancellation releases the reservation exactly once", async (t) => {
  const { call, stock, db, sample, act, base } = await shopFixture(t);
  db.prepare("UPDATE shop_skus SET stock=1 WHERE sku=?").run(
    sample.items[0].sku,
  );
  const buyers = ["buyer", "other"];
  const responses = await Promise.all(
    buyers.map((user) =>
      fetch(base + "/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer demo-" + user,
          "Idempotency-Key": "first-order",
        },
        body: JSON.stringify(sample),
      }),
    ),
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await stock(), 0);
  const index = responses.findIndex((r) => r.status === 201);
  const { id } = await responses[index].json();
  const winner = buyers[index];
  const loser = buyers[1 - index];
  const payment = await act(winner, id, "payments", {});
  const cancel = () => act(winner, id, "cancel", {}, 200, "cancel-once");
  const closed = await cancel();
  assert.equal(closed.status, "cancelled");
  assert.equal(closed.payments[0].status, "closed");
  assert.deepEqual(await cancel(), closed);
  await act(winner, id, "cancel", {}, 409);
  await act(
    winner,
    id,
    "simulate-payment",
    { paymentId: payment.payments[0].id, result: "success" },
    409,
  );
  assert.equal(await stock(), 1);
  await call("POST", "/orders", loser, sample, 201, "first-order");
  assert.equal(await stock(), 0);
});

test("retry keys are per actor, survive database reloading and protect snapshots against later catalog changes", async (t) => {
  const { call, sample, order, db, stock } = await shopFixture(t);
  for (const key of [null, "bad key", "x".repeat(97)])
    await call("POST", "/orders", "buyer", sample, 400, key);
  const key = "repeat-1";
  const [first, retry] = await Promise.all([order({}, key), order({}, key)]);
  assert.deepEqual(first, retry);
  await call(
    "POST",
    "/orders",
    "buyer",
    { ...sample, expectedTotalFen: 123 },
    409,
    key,
  );
  await call("POST", "/orders/" + first.id + "/cancel", "buyer", {}, 409, key);
  const second = await call("POST", "/orders", "other", sample, 201, key);
  assert.notEqual(first.id, second.id);
  assert.equal(await stock(), 18);
  db.prepare(
    "UPDATE shop_skus SET name='Changed',price_fen=20000 WHERE sku=?",
  ).run(sample.items[0].sku);
  const restarted = await shopFixture(t, db.serialize());
  const replay = await restarted.call(
    "POST",
    "/orders",
    "buyer",
    { ...sample, items: [{ quantity: 1, sku: sample.items[0].sku }] },
    201,
    key,
  );
  assert.deepEqual(replay, first);
  assert.equal((await restarted.pay(first.id)).payments[0].amountFen, 19900);
  assert.equal((await restarted.order({}, key)).status, "paid");
  await restarted.call("POST", "/orders", "buyer", sample, 409);
  assert.equal(await restarted.stock(), 18);
});

test("buyers see only their own orders while the operator can page through all orders", async (t) => {
  const { order, call, sample, act } = await shopFixture(t);
  await call("GET", "/orders", undefined, undefined, 401);
  await call("POST", "/orders", "operator", sample, 403);
  const mine = await order();
  const other = await call("POST", "/orders", "other", sample, 201);
  await call("GET", "/orders/" + mine.id, "other", undefined, 404);
  await act("buyer", other.id, "cancel", {}, 404);
  await act("operator", mine.id, "cancel", {}, 403);
  assert.deepEqual((await call("GET", "/orders", "buyer")).items, [mine]);
  assert.deepEqual((await call("GET", "/orders", "other")).items, [other]);
  assert.deepEqual((await call("GET", "/orders", "operator")).items, [
    other,
    mine,
  ]);
  assert.deepEqual(
    (await call("GET", "/orders?limit=1&offset=1", "operator")).items,
    [mine],
  );
  await call("GET", "/orders?limit=101", "operator", undefined, 400);
});

test("sandbox rejects foreign tables, cross-origin requests, malformed payloads and oversized input", async (t) => {
  const foreign = new Database(":memory:");
  t.after(() => foreign.close());
  foreign.exec("CREATE TABLE profiles(id TEXT)");
  assert.throws(() => createSandbox(foreign), /独立/);
  assert.equal(
    foreign
      .prepare("SELECT count(*) FROM sqlite_master WHERE type='table'")
      .pluck()
      .get(),
    1,
  );
  const { base, order, call } = await shopFixture(t);
  const { id } = await order();
  const path = "/orders/" + id;
  const post = (data, headers = {}) =>
    fetch(base + path + "/cancel", {
      method: "POST",
      headers: {
        Authorization: "Bearer demo-buyer",
        "Content-Type": "application/json",
        "Idempotency-Key": "check",
        ...headers,
      },
      body: data,
    });
  assert.equal(
    (await post("{}", { Origin: "https://example.invalid" })).status,
    403,
  );
  assert.equal(
    (await post("{}", { "Content-Type": "text/plain" })).status,
    415,
  );
  assert.equal((await post("{")).status, 400);
  assert.equal(
    (await post(JSON.stringify({ field: "a".repeat(25000) }))).status,
    413,
  );
  assert.equal((await call("GET", path, "buyer")).status, "pending_payment");
  const spec = await (await fetch(new URL("/openapi.json", base))).json();
  const ops = Object.values(spec.paths).flatMap((p) => Object.values(p));
  assert.equal(ops.length, 14);
  for (const op of ops.filter((o) => o.requestBody))
    assert.ok(op.responses["415"]);
});
