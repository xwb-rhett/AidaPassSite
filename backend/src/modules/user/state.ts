import type { Express } from "express";
import type { VisitorState } from "@aidapass/shared/types";
import { type DB, getContent } from "../../database";
import { assert, HttpError } from "../../middleware/http";
import { plainObject } from "../../input";

const blankState = (): VisitorState => ({
  revision: 0,
  assessment: { answers: {}, step: 0, completed: false },
  learning: {},
  bag: [],
  recommendation: null,
});
export function stateFor(db: DB, id: string): VisitorState {
  const row = db
    .prepare("SELECT revision,body FROM visitor_state WHERE visitor_id=?")
    .get(id) as any;
  return row
    ? { ...JSON.parse(row.body), revision: row.revision }
    : blankState();
}
function validateState(db: DB, input: any): VisitorState {
  assert(
    plainObject(input) &&
      Number.isSafeInteger(input.revision) &&
      input.revision >= 0,
    "状态版本无效，请刷新后重试。",
  );
  const { assessment, learning, bag } = input;
  const config = getContent(db, "config", "assessment");
  assert(
    plainObject(assessment) && plainObject(assessment.answers),
    "测评答案格式无效。",
  );
  const questions = config.questions;
  for (const [id, optionId] of Object.entries(assessment.answers)) {
    const q = questions.find((q: any) => q.id === id);
    assert(
      q?.options.some((o: any) => o.id === optionId),
      "测评选项不存在。",
    );
  }
  assert(
    Number.isInteger(assessment.step) &&
      assessment.step >= 0 &&
      assessment.step < questions.length,
    "测评步骤无效。",
  );
  assert(typeof assessment.completed === "boolean", "测评完成状态无效。");
  assert(
    !assessment.completed ||
      Object.keys(assessment.answers).length === questions.length,
    "请先完成所有题目。",
  );
  assert(plainObject(learning), "学习记录无效。");
  assert(Object.keys(learning).length <= 100, "学习记录过多。");
  for (const [id, status] of Object.entries(learning))
    assert(
      getContent(db, "courses", id) &&
        ["selected", "learning", "completed"].includes(String(status)),
      "课程或学习状态无效。",
    );
  assert(
    Array.isArray(bag) && bag.length <= 50,
    "配置清单最多包含 50 种装备。",
  );
  const ids = new Set();
  for (const item of bag) {
    assert(
      plainObject(item) &&
        typeof item.productId === "string" &&
        getContent(db, "gear", item.productId),
      "装备不存在。",
    );
    assert(
      !ids.has(item.productId) &&
        Number.isInteger(item.quantity) &&
        item.quantity >= 1 &&
        item.quantity <= 99,
      "装备数量应为 1–99，且不能重复。",
    );
    ids.add(item.productId);
  }
  let recommendation = null;
  if (assessment.completed) {
    const scores: Record<string, number> = {
      thinker: 0,
      creator: 0,
      organizer: 0,
    };
    for (const q of questions)
      scores[
        q.options.find((o: any) => o.id === assessment.answers[q.id]).archetype
      ]++;
    const winner = Object.keys(scores).sort((a, b) => scores[b] - scores[a])[0];
    recommendation = config.recommendations[winner];
  }
  return {
    revision: input.revision,
    assessment: {
      answers: assessment.answers,
      step: assessment.step,
      completed: assessment.completed,
    },
    learning,
    bag: bag.map(({ productId, quantity }: any) => ({ productId, quantity })),
    recommendation,
  };
}

export function registerVisitorState(app: Express, db: DB) {
  app.get("/api/me/state", (_req, res) =>
    res.json(stateFor(db, res.locals.visitorId)),
  );
  app.put("/api/me/state", (req, res) => {
    const state = validateState(db, req.body);
    const result = db.transaction(() => {
      const current = stateFor(db, res.locals.visitorId);
      if (current.revision !== state.revision)
        throw new HttpError(409, "记录已在其他页面更新，请重新加载后再操作。");
      state.revision++;
      db.prepare(
        "INSERT INTO visitor_state VALUES (?,?,?,?) ON CONFLICT(visitor_id) DO UPDATE SET revision=excluded.revision,body=excluded.body,updated_at=excluded.updated_at",
      ).run(
        res.locals.visitorId,
        state.revision,
        JSON.stringify(state),
        new Date().toISOString(),
      );
      return state;
    })();
    res.json(result);
  });
}
