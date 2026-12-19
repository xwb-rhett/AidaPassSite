import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { register } from "tsx/esm/api";
import { destinationFor } from "../public/auth.js";

const runtime = register({ namespace: "ability" });
const load = (name) =>
  runtime.import(
    "../src/pages/base/assessment/" + name + ".tsx",
    import.meta.url,
  );
const { AbilityChoices, SubmissionReview, answered, canStart, siteLogin } =
  await load("AbilityChoices");
const { AbilityPortrait } = await load("AbilityPortrait");

const guest = {
  account: null,
  enabled: true,
  fullEnabled: true,
  canStartFull: false,
};
const member = {
  ...guest,
  account: { source: "site", verified: true, email: "member@example.org" },
  canStartFull: true,
};
function choices(access, consent = true, busy = false) {
  return renderToStaticMarkup(
    createElement(AbilityChoices, {
      access,
      consent,
      busy,
      onConsent() {},
      onStart() {},
    }),
  );
}

test("visitors can start only quick and return from the main login page", () => {
  const page = choices(guest);
  assert.match(page, /免注册/);
  assert.match(page, /约 20–30 分钟/);
  assert.match(page, /<button>开始 10 题/);
  assert.doesNotMatch(page, /开始 46 题/);
  assert.match(page, /href="\/login\.html\?next=ability"/);
  const link = new URL(siteLogin, "https://example.org");
  assert.equal(
    destinationFor(link.searchParams.get("next"), link.origin),
    "/ability",
  );
  assert.equal(canStart({ ...guest, canStartFull: true }, "full"), false);
});

test("verified users can choose full directly without an existing quick attempt", () => {
  for (const source of ["site", "ability"]) {
    const access = { ...member, account: { ...member.account, source } };
    const page = choices(access);
    assert.match(page, /<button>开始 10 题/);
    assert.match(page, /<button>开始 46 题/);
    assert.doesNotMatch(page, /免注册|登录或注册/);
    for (const pending of [
      choices(access, false),
      choices(access, true, true),
    ]) {
      assert.equal(pending.match(/<button disabled/g)?.length, 2);
    }
  }
  assert.match(choices({ ...member, enabled: false }), /<button>开始 46 题/);
});

test("full stays closed if unverified, disabled, or denied by server", () => {
  const unverified = {
    ...member,
    account: { ...member.account, source: "ability", verified: false },
  };
  assert.match(choices(unverified), /请先验证邮箱/);
  for (const access of [
    unverified,
    { ...member, fullEnabled: false },
    { ...member, canStartFull: false },
  ]) {
    assert.equal(canStart(access, "full"), false);
    assert.doesNotMatch(choices(access), /开始 46 题/);
  }
  const closed = choices({ ...guest, fullEnabled: false });
  assert.match(closed, /完整测试暂未开放/);
  assert.doesNotMatch(closed, /登录或注册/);
});

test("every question needs a selection including an explicit opt-out or distinct paired choices", () => {
  for (const choice of [0, 1, -1, { best: 0, worst: 1 }]) {
    assert.equal(answered(choice), true);
  }
  for (const missing of [
    undefined,
    {},
    { best: 1 },
    { worst: 2 },
    { best: 0, worst: 0 },
  ]) {
    assert.equal(answered(missing), false);
  }
});

test("quick review displays progress without requiring a confidence estimate", () => {
  function review(mode, count, total) {
    return renderToStaticMarkup(
      createElement(SubmissionReview, {
        mode,
        count,
        total,
        objectiveCount: 15,
        prediction: null,
        onPredict() {},
      }),
    );
  }
  const quick = review("quick", 10, 10);
  assert.match(quick, /已答 10 \/ 10 题/);
  assert.doesNotMatch(quick, /input|预计|自评/);
  assert.match(review("quick", 9, 10), /已答 9 \/ 10 题/);
  const full = review("full", 46, 46);
  assert.match(full, /提交前自评/);
  assert.match(full, /<input[^>]*required/);
});

function portrait(mode, scores) {
  const dimensions = scores.map((score, i) => ({
    id: "D" + (i + 1),
    name: "维度" + (i + 1),
    score,
  }));
  return renderToStaticMarkup(
    createElement(AbilityPortrait, {
      mode,
      dimensions,
      label: "协作统筹者",
      total: 69.6,
    }),
  );
}

test("quick highlights only observed scores and never displays a full archetype", () => {
  const single = portrait("quick", [25, 50, 100, 75, 50]);
  assert.match(single, /简版画像/);
  assert.match(single, /「维度3」得分最高/);
  assert.doesNotMatch(single, /协作统筹者|五维综合得分|完整画像/);
  assert.match(
    portrait("quick", [50, 25, 0, 0, 50]),
    /「维度1」、「维度5」并列最高/,
  );
  assert.match(portrait("quick", [0, 0, 0, 0, 0]), /还看不出优势/);
  assert.match(portrait("quick", [100, 100, 100, 100, 100]), /都答对/);
});

test("full portrait presents the server classification and total", () => {
  const page = portrait("full", [60, 95, 70, 50, 73]);
  assert.match(page, /完整画像 · 协作统筹者/);
  assert.match(page, /「维度2」得分最高/);
  assert.match(page, /<strong>70<\/strong>/);
  assert.doesNotMatch(page, /简版画像/);
});
