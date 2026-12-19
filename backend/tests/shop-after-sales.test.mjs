import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { shopFixture } from "./shop-fixture.mjs";

const apply = "after-sales";
const review = "after-sales/review";
const sendBack = "after-sales/return";
const receive = "after-sales/receive";
const shipment = { carrier: "测试快递", trackingNo: "TEST-1234" };
const reason = { reason: "选错型号" };

test("before shipment only the buyer can apply and operator approval refunds the captured total exactly once", async (t) => {
  const { order, pay, act, stock } = await shopFixture(t);
  const initial = await stock();
  const { id } = await order();
  await act("buyer", id, apply, reason, 409);
  const paid = await pay(id);
  await act("other", id, apply, reason, 404);
  await act("operator", id, apply, reason, 403);
  await act("buyer", id, apply, { reason: " " }, 400);
  await act("buyer", id, apply, { reason: "退".repeat(301) }, 400);
  await act("buyer", id, apply, { ...reason, amountFen: 1 }, 400);

  const requested = await act("buyer", id, apply, reason);
  const sale = requested.afterSales[0];
  assert.equal(sale.kind, "refund_only");
  assert.equal(sale.status, "requested");
  assert.equal(requested.status, "paid");
  await act("buyer", id, apply, reason, 409);
  await act("operator", id, "shipment", shipment, 409);

  const approval = { caseId: sale.id, decision: "approve" };
  await act("buyer", id, review, approval, 403);
  await act("operator", id, review, { ...approval, amountFen: 1 }, 400);
  assert.equal(await stock(), initial - 1);
  const key = randomUUID();
  const result = await act("operator", id, review, approval, 200, key);
  assert.equal(result.status, "refunded");
  assert.equal(result.afterSales[0].status, "refunded");
  assert.equal(result.afterSales[0].restocked, true);
  assert.equal(result.refund.caseId, sale.id);
  assert.equal(result.refund.paymentId, paid.payments.at(-1).id);
  assert.equal(result.refund.amountFen, paid.subtotalFen + paid.shippingFen);
  const retry = await act("operator", id, review, approval, 200, key);
  assert.deepEqual(retry.refund, result.refund);
  await act("operator", id, review, approval, 409);
  await act("buyer", id, apply, reason, 409);
  await act("operator", id, "shipment", shipment, 409);
  assert.equal(await stock(), initial);
});

test("rejections require a reason, release the shipping hold and cannot approve a later request", async (t) => {
  const { order, act, pay } = await shopFixture(t);
  const { id } = await order();
  await pay(id);
  const first = await act("buyer", id, apply, reason);
  const decision = { caseId: first.afterSales[0].id, decision: "reject" };
  await act("operator", id, review, decision, 400);
  const rejection = { ...decision, note: "请补充实际型号" };
  const rejected = await act("operator", id, review, rejection);
  assert.equal(rejected.status, "paid");
  assert.equal(rejected.afterSales[0].note, rejection.note);
  assert.equal(rejected.afterSales[0].status, "rejected");
  const next = await act("buyer", id, apply, { reason: "计划改选另一型号" });
  assert.equal(next.afterSales.length, 2);
  const caseId = next.afterSales[1].id;
  assert.notEqual(caseId, decision.caseId);
  await act("operator", id, review, { ...decision, decision: "approve" }, 409);
  await act("operator", id, review, { ...rejection, caseId });
  const sent = await act("operator", id, "shipment", shipment);
  assert.equal(sent.status, "shipped");
});

for (const completed of [false, true]) {
  const stage = completed ? "completed" : "shipped";
  test(`${stage} order requires approved return shipping and inspection before refund`, async (t) => {
    const { order, pay, stock, act } = await shopFixture(t);
    const initial = await stock();
    const { id } = await order();
    const paid = await pay(id);
    await act("operator", id, "shipment", shipment);
    if (completed) await act("buyer", id, "confirm-receipt", {});
    const request = await act("buyer", id, apply, reason);
    const { id: caseId, kind } = request.afterSales[0];
    assert.equal(kind, "return_refund");
    const parcel = { ...shipment, caseId, trackingNo: "BACK-3456" };
    const inspection = { caseId, restock: !completed };
    await act("buyer", id, sendBack, parcel, 409);
    const approved = await act("operator", id, review, {
      caseId,
      decision: "approve",
    });
    assert.equal(approved.afterSales[0].status, "awaiting_return");
    assert.equal(approved.status, stage);
    assert.equal(approved.refund, undefined);
    await act("operator", id, receive, inspection, 409);
    await act("buyer", id, sendBack, { ...parcel, trackingNo: "?" }, 400);
    await act("other", id, sendBack, parcel, 404);
    const sent = await act("buyer", id, sendBack, parcel);
    assert.equal(
      sent.afterSales[0].returnShipment.trackingNo,
      parcel.trackingNo,
    );
    assert.equal(sent.afterSales[0].status, "return_shipped");
    assert.equal(sent.shipment.trackingNo, shipment.trackingNo);
    await act("buyer", id, "confirm-receipt", {}, 409);
    await act("buyer", id, receive, inspection, 403);
    await act("operator", id, receive, { caseId, restock: "false" }, 400);
    assert.equal(await stock(), initial - 1);

    const result = await act("operator", id, receive, inspection);
    assert.equal(result.status, "refunded");
    assert.equal(result.refund.amountFen, paid.totalFen);
    assert.equal(result.afterSales[0].restocked, inspection.restock);
    assert.ok(result.afterSales[0].receivedAt);
    await act("operator", id, receive, inspection, 409);
    assert.equal(await stock(), inspection.restock ? initial : initial - 1);
  });
}
