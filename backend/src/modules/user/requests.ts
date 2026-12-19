import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { type DB, getContent } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { hash, plainObject } from "../../input";
import { stateFor } from "./state";

// Visitor enquiries and compute interest only. These are not paid orders.
export function registerRequests(app: Express, db: DB) {
  const requestView = (row: any) => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    createdAt: row.created_at,
    details: JSON.parse(row.body),
  });
  app.get("/api/requests", (_req, res) =>
    res.json(
      (
        db
          .prepare(
            "SELECT * FROM requests WHERE visitor_id=? ORDER BY created_at DESC LIMIT 100",
          )
          .all(res.locals.visitorId) as any[]
      ).map(requestView),
    ),
  );
  app.get("/api/requests/:id", (req, res) => {
    const row = db
      .prepare("SELECT * FROM requests WHERE visitor_id=? AND id=?")
      .get(res.locals.visitorId, req.params.id);
    if (!row) throw new HttpError(404, "记录不存在或不属于本浏览器。");
    res.json(requestView(row));
  });
  app.post("/api/requests/:kind", (req, res) => {
    const kind = req.params.kind;
    assert(["compute", "inquiry"].includes(kind), "申请类型无效。");
    const input = req.body;
    assert(plainObject(input), "提交格式无效。");
    assert(
      typeof input.idempotencyKey === "string" &&
        /^[a-f0-9-]{36}$/.test(input.idempotencyKey),
      "提交标识无效。",
    );
    assert(
      typeof input.email === "string" &&
        input.email.length <= 254 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email),
      "请输入有效邮箱。",
    );
    assert(
      typeof input.name === "string" && input.name.trim().length <= 100,
      "工作台或团队名称最多 100 字。",
    );
    assert(input.consent === true, "请先确认申请记录说明。");
    const canonical = {
      kind,
      email: input.email.trim().toLowerCase(),
      name: input.name.trim(),
      tier: kind === "compute" ? input.tier : null,
      scenario: kind === "compute" ? input.scenario : null,
    };
    if (kind === "compute") {
      assert(
        typeof input.tier === "string" && getContent(db, "tiers", input.tier),
        "请选择有效算力档位。",
      );
      assert(
        ["个人实践", "高校实验班", "Agent 自动化"].includes(input.scenario),
        "请选择使用场景。",
      );
    }
    const payloadHash = hash(JSON.stringify(canonical));
    const result = db.transaction(() => {
      const previous = db
        .prepare(
          "SELECT * FROM requests WHERE visitor_id=? AND idempotency_key=?",
        )
        .get(res.locals.visitorId, input.idempotencyKey) as any;
      if (previous) {
        if (previous.payload_hash !== payloadHash)
          throw new HttpError(409, "该提交标识已用于其他内容，请重新提交。");
        return { row: previous, created: false };
      }
      const recent = db
        .prepare(
          "SELECT count(*) AS n FROM requests WHERE visitor_id=? AND created_at>?",
        )
        .get(
          res.locals.visitorId,
          new Date(Date.now() - 3600000).toISOString(),
        ) as any;
      if (recent.n >= 10)
        throw new HttpError(429, "每小时最多提交 10 条申请，请稍后再试。");
      const details: any = { email: canonical.email, name: canonical.name };
      if (kind === "compute")
        Object.assign(details, { tier: input.tier, scenario: input.scenario });
      else {
        const bag = stateFor(db, res.locals.visitorId).bag;
        assert(bag.length > 0, "请先加入装备并保存配置清单。");
        details.items = bag.map((item) => {
          const p = getContent(db, "gear", item.productId);
          assert(p, "清单含不可用装备，请更新后提交。");
          return {
            productId: p.id,
            name: p.name,
            quantity: item.quantity,
            unitPrice: p.price,
          };
        });
        details.total =
          details.items.reduce(
            (sum: number, item: any) =>
              sum + Math.round(item.unitPrice * 100) * item.quantity,
            0,
          ) / 100;
        details.priceNotice = "展示参考价格，非订单或付款凭证";
      }
      const row = {
        id: randomUUID(),
        visitor_id: res.locals.visitorId,
        idempotency_key: input.idempotencyKey,
        payload_hash: payloadHash,
        kind,
        status: "pending",
        body: JSON.stringify(details),
        created_at: new Date().toISOString(),
      };
      db.prepare(
        "INSERT INTO requests VALUES (@id,@visitor_id,@idempotency_key,@payload_hash,@kind,@status,@body,@created_at)",
      ).run(row);
      return { row, created: true };
    })();
    res.status(result.created ? 201 : 200).json(requestView(result.row));
  });
}
