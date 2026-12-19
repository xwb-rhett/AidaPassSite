import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { shopFixture } from "./shop-fixture.mjs";

const shipment = { carrier: "联调快递", trackingNo: "TEST-20261215-01" };
const success = (paymentId) => ({ paymentId, result: "success" });

test("payment attempts use the saved order total, deduplicate retries and allow another attempt after failure", async (t) => {
  const { order, act, stock } = await shopFixture(t);
  const { id, totalFen } = await order();
  const reservedStock = await stock();
  await act("buyer", id, "payments", { amountFen: 1 }, 400);
  const [first, duplicate] = await Promise.all([
    act("buyer", id, "payments", {}),
    act("buyer", id, "payments", {}),
  ]);
  assert.equal(first.payments.length, 1);
  assert.deepEqual(duplicate.payments, first.payments);
  assert.equal(duplicate.events.length, first.events.length);
  const payment = first.payments[0];
  assert.equal(payment.amountFen, totalFen);
  assert.equal(payment.status, "pending");

  const settle = (body, status) =>
    act("buyer", id, "simulate-payment", body, status);
  await settle({ ...success(payment.id), amountFen: 1 }, 400);
  await settle({ paymentId: payment.id, result: "paid" }, 400);
  await settle(success(randomUUID()), 409);
  const failed = await settle({ paymentId: payment.id, result: "failure" });
  assert.equal(failed.status, "pending_payment");
  assert.equal(failed.payments[0].status, "failed");
  assert.equal(failed.paidAt, undefined);

  const retry = await act("buyer", id, "payments", {});
  assert.equal(retry.payments.length, 2);
  const next = retry.payments[1];
  assert.notEqual(next.id, payment.id);
  await settle(success(payment.id), 409);
  const [paid, replay] = await Promise.all([
    settle(success(next.id)),
    settle(success(next.id)),
  ]);
  assert.equal(paid.status, "paid");
  assert.equal(paid.payments[1].status, "succeeded");
  assert.ok(paid.paidAt);
  assert.equal(paid.payments[1].settledAt, paid.paidAt);
  assert.deepEqual(replay, paid);
  await settle({ paymentId: next.id, result: "failure" }, 409);
  await act("buyer", id, "payments", {}, 409);
  assert.equal(await stock(), reservedStock);
});

test("a payment attempt cannot settle a different order or an expired reservation", async (t) => {
  const { act, order, call, advance, stock } = await shopFixture(t);
  const initialStock = await stock();
  const first = await order();
  const second = await order();
  const payment = (await act("buyer", first.id, "payments", {})).payments[0];
  await act("buyer", second.id, "payments", {});
  await act("buyer", second.id, "simulate-payment", success(payment.id), 409);
  advance(31 * 60_000);
  await act("buyer", first.id, "simulate-payment", success(payment.id), 409);
  for (const { id } of [first, second]) {
    const expired = await call("GET", "/orders/" + id, "buyer");
    assert.equal(expired.status, "expired");
    assert.equal(expired.payments[0].status, "closed");
  }
  assert.equal(await stock(), initialStock);
});

test("only an operator can ship a paid order and only its buyer can confirm receipt", async (t) => {
  const { order, act, call } = await shopFixture(t);
  const { id } = await order();
  const ship = (data, status, key) =>
    act("operator", id, "shipment", data, status, key);
  await ship(shipment, 409);
  await act("buyer", id, "confirm-receipt", {}, 409);
  await act("other", id, "payments", {}, 404);
  const payment = (await act("buyer", id, "payments", {})).payments[0];
  await act("other", id, "simulate-payment", success(payment.id), 404);
  await act("operator", id, "simulate-payment", success(payment.id), 403);
  await act("buyer", id, "simulate-payment", success(payment.id));
  await act("buyer", id, "shipment", shipment, 403);
  await act("buyer", id, "confirm-receipt", {}, 409);
  await ship({ ...shipment, carrier: "  " }, 400);
  await ship({ ...shipment, trackingNo: "  " }, 400);
  await ship({ ...shipment, trackingNo: "bad/tracking" }, 400);
  await ship({ ...shipment, trackingNo: "A".repeat(65) }, 400);
  await ship({ ...shipment, shippedAt: "2026-12-15" }, 400);

  const key = randomUUID();
  const sent = await ship(shipment, 200, key);
  assert.equal(sent.status, "shipped");
  assert.equal(sent.shipment.carrier, shipment.carrier);
  assert.equal(sent.shipment.trackingNo, shipment.trackingNo);
  assert.ok(sent.shipment.shippedAt);
  assert.deepEqual(await ship(shipment, 200, key), sent);
  await ship({ ...shipment, trackingNo: "NEW-0001" }, 409);
  await act("operator", id, "confirm-receipt", {}, 403);
  await act("other", id, "confirm-receipt", {}, 404);

  const completed = await act("buyer", id, "confirm-receipt", {});
  assert.equal(completed.status, "completed");
  assert.ok(completed.completedAt);
  await act("buyer", id, "confirm-receipt", {}, 409);
  await act("buyer", id, "simulate-payment", success(payment.id));
  const final = await call("GET", "/orders/" + id, "buyer");
  assert.deepEqual(final, completed);
});
