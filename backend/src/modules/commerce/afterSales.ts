import { randomUUID } from "node:crypto";
import { assert } from "../../middleware/http";
import {
  fields,
  hasActiveCase,
  requireState,
  textField,
  type OrderAction,
} from "./core";
import { shipmentFields } from "./fulfillment";
import type { AfterSale, Order } from "./types";

// A stale review must never approve a newer request on the same order.
function currentCase(
  order: Order,
  body: Record<string, unknown>,
  expected: AfterSale["status"],
) {
  const id = textField(body, "caseId", 64);
  const sale = order.afterSales.at(-1);
  requireState(
    sale && sale.id === id && sale.status === expected,
    "售后单不存在或状态已变化，请刷新订单。",
  );
  return sale;
}

// Local simulator only. The full captured amount includes shipping. Record
// refund and stock disposition in the order action's single transaction.
function refund(
  order: Order,
  sale: AfterSale,
  ctx: { now: string; releaseStock(): void },
  restock: boolean,
) {
  const payment = order.payments.find((item) => item.status === "succeeded");
  requireState(
    !order.refund && payment && payment.amountFen === order.totalFen,
    "未找到可全额退款的支付记录。",
  );
  if (restock) ctx.releaseStock();
  sale.restocked = restock;
  sale.status = "refunded";
  order.status = "refunded";
  order.refund = {
    id: randomUUID(),
    paymentId: payment.id,
    caseId: sale.id,
    amountFen: payment.amountFen,
    refundedAt: ctx.now,
  };
}

export function registerAfterSales(action: OrderAction) {
  action("buyer", "after-sales", (order, body, ctx) => {
    fields(body, ["reason"]);
    const reason = textField(body, "reason", 300);
    requireState(
      order.status === "paid" ||
        order.status === "shipped" ||
        order.status === "completed",
      "仅已支付、已发货或已完成的订单可以申请售后。",
    );
    requireState(!hasActiveCase(order), "本订单已有办理中的售后申请。");
    order.afterSales.push({
      id: randomUUID(),
      kind: order.status === "paid" ? "refund_only" : "return_refund",
      reason,
      status: "requested",
      createdAt: ctx.now,
    });
  });

  action("operator", "after-sales/review", (order, body, ctx) => {
    fields(body, ["caseId", "decision", "note"]);
    const sale = currentCase(order, body, "requested");
    const { decision } = body;
    assert(decision === "approve" || decision === "reject", "审核决定无效。");
    if (decision === "reject" || body.note !== undefined)
      sale.note = textField(body, "note", 300);
    sale.reviewedAt = ctx.now;
    if (decision === "reject") {
      sale.status = "rejected";
    } else if (sale.kind === "refund_only") {
      requireState(order.status === "paid", "已发货的订单需先退货。");
      refund(order, sale, ctx, true);
    } else {
      sale.status = "awaiting_return";
    }
  });

  action("buyer", "after-sales/return", (order, body, ctx) => {
    fields(body, ["caseId", "carrier", "trackingNo"]);
    const sale = currentCase(order, body, "awaiting_return");
    sale.returnShipment = { ...shipmentFields(body), shippedAt: ctx.now };
    sale.status = "return_shipped";
  });

  action("operator", "after-sales/receive", (order, body, ctx) => {
    fields(body, ["caseId", "restock"]);
    const sale = currentCase(order, body, "return_shipped");
    assert(typeof body.restock === "boolean", "请确认退货是否可重新入库。");
    sale.receivedAt = ctx.now;
    refund(order, sale, ctx, body.restock);
  });
}
