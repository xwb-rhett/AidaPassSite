export type Role = "buyer" | "operator";
export type Actor = { id: string; role: Role };
export type Address = { recipient: string; phone: string; address: string };
export type Line = {
  sku: string;
  name: string;
  unitPriceFen: number;
  quantity: number;
};
export type Shipment = {
  carrier: string;
  trackingNo: string;
  shippedAt: string;
};
export type Payment = {
  id: string;
  amountFen: number;
  status: "pending" | "succeeded" | "failed" | "closed";
  createdAt: string;
  settledAt?: string;
};
export type AfterSale = {
  id: string;
  kind: "refund_only" | "return_refund";
  reason: string;
  status:
    | "requested"
    | "rejected"
    | "awaiting_return"
    | "return_shipped"
    | "refunded";
  createdAt: string;
  reviewedAt?: string;
  note?: string;
  returnShipment?: Shipment;
  receivedAt?: string;
  restocked?: boolean;
};
export type Refund = {
  id: string;
  paymentId: string;
  caseId: string;
  amountFen: number;
  refundedAt: string;
};
export type Quote = {
  items: Line[];
  subtotalFen: number;
  shippingFen: number;
  totalFen: number;
  currency: "CNY";
};
export type Order = Quote & {
  id: string;
  buyerId: string;
  address: Address;
  status:
    | "pending_payment"
    | "paid"
    | "shipped"
    | "completed"
    | "cancelled"
    | "expired"
    | "refunded";
  createdAt: string;
  expiresAt: string;
  updatedAt: string;
  paidAt?: string;
  completedAt?: string;
  payments: Payment[];
  shipment?: Shipment;
  afterSales: AfterSale[];
  refund?: Refund;
  events: { action: string; at: string; actor: Role | "system" }[];
};
