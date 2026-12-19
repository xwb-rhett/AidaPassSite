import { randomUUID } from "node:crypto";
import { assert } from "../../middleware/http";
import {
  fields,
  hasActiveCase,
  requireState,
  textField,
  type OrderAction,
} from "./core";

export function shipmentFields(body: Record<string, unknown>) {
  const carrier = textField(body, "carrier", 48);
  const trackingNo = textField(body, "trackingNo", 64);
  assert(
    /^[a-zA-Z0-9][a-zA-Z0-9-]{2,62}[a-zA-Z0-9]$/.test(trackingNo),
    "请填写 4 到 64 位运单号，仅支持字母、数字和中间的连字符。",
  );
  return { carrier, trackingNo };
}

export function registerFulfillment(action: OrderAction) {
  action("buyer", "payments", (order, body, ctx) => {
    fields(body, []);
    requireState(
      order.status === "pending_payment" && !hasActiveCase(order),
      "订单当前不能支付。",
    );

    // Clicking again while waiting for a result reuses the same attempt.
    if (order.payments.some((item) => item.status === "pending")) return;
    order.payments.push({
      id: randomUUID(),
      amountFen: order.totalFen,
      status: "pending",
      createdAt: ctx.now,
    });
  });

  // Local test provider only. The buyer selects an outcome, never an amount.
  action("buyer", "simulate-payment", (order, body, ctx) => {
    fields(body, ["paymentId", "result"]);
    const paymentId = textField(body, "paymentId", 64);
    const { result } = body;
    assert(
      result === "success" || result === "failure",
      "请选择模拟支付结果。",
    );
    const payment = order.payments.find((item) => item.id === paymentId);
    requireState(
      payment && payment.amountFen === order.totalFen,
      "支付流水与当前订单不匹配。",
    );

    const outcome = result === "success" ? "succeeded" : "failed";
    // A late replay must not reopen an order that has already shipped or closed.
    if (payment.status === outcome) return;
    requireState(
      payment.status === "pending" &&
        order.status === "pending_payment" &&
        !hasActiveCase(order),
      "此支付流水已结束或订单状态已变更。",
    );
    payment.status = outcome;
    payment.settledAt = ctx.now;
    if (outcome === "succeeded") {
      order.status = "paid";
      order.paidAt = ctx.now;
    }
  });

  action("operator", "shipment", (order, body, ctx) => {
    fields(body, ["carrier", "trackingNo"]);
    requireState(
      order.status === "paid" && !order.shipment && !hasActiveCase(order),
      "仅已付款且无进行中售后的订单可以发货。",
    );
    order.shipment = { ...shipmentFields(body), shippedAt: ctx.now };
    order.status = "shipped";
  });

  action("buyer", "confirm-receipt", (order, body, ctx) => {
    fields(body, []);
    requireState(
      order.status === "shipped" && order.shipment && !hasActiveCase(order),
      "仅已发货且无进行中售后的订单可以确认收货。",
    );
    order.status = "completed";
    order.completedAt = ctx.now;
  });
}
