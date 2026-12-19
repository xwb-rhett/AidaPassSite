import { test } from "node:test";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";

const { refreshFeedWindow } = await tsImport(
  "../src/pages/site/useLiveFeed.ts",
  import.meta.url,
);

function reader(items) {
  return async (before, limit) => {
    assert.ok(limit > 0 && limit <= 60);
    const start = before ? items.findIndex((row) => row.id === before) + 1 : 0;
    const page = items.slice(start, start + limit);
    return {
      items: page,
      next: items.length > start + limit ? page.at(-1).id : null,
    };
  };
}

test("switching sample visibility takes effect even with a scroll anchor", async () => {
  const live = { id: "live", createdAt: "2026-01-01" };
  const sample = { id: "sample-one", createdAt: "2026-01-02" };
  const hidden = { items: [live], next: null, hasSamples: false };
  const shown = { items: [sample, live], next: null, hasSamples: true };
  for (const [start, next] of [
    [hidden, shown],
    [shown, hidden],
  ]) {
    const result = await refreshFeedWindow(start, true, async () => next);
    assert.deepEqual(result.page, next);
    assert.equal(result.deferred, undefined);
  }
});

test("scrolled feeds update the entire loaded range and hold only genuine additions", async () => {
  const original = Array.from({ length: 90 }, (_, i) => ({
    id: "post-" + (999 - i),
    createdAt: "2026-01-02",
    title: "旧标题",
  }));
  const current = { items: original.slice(0, 72), next: original[71].id };
  const edited = original.filter((_, index) => index !== 0 && index !== 35);
  edited[66] = { ...edited[66], title: "新标题" };
  const removed = await refreshFeedWindow(current, true, reader(edited));
  assert.deepEqual(removed.page.items, edited.slice(0, 72));
  assert.equal(removed.page.next, edited[71].id);
  assert.equal(removed.deferred, undefined);

  const latest = { id: "new", createdAt: "2026-01-03", title: "新增帖子" };
  const updates = reader([latest, ...edited]);
  const pending = await refreshFeedWindow(current, true, updates);
  assert.equal(pending.deferred.items[0], latest);
  assert.deepEqual(pending.page, removed.page);
  const cancelled = await refreshFeedWindow(pending.page, true, reader(edited));
  assert.equal(cancelled.deferred, undefined);
  assert.deepEqual(cancelled.page, removed.page);
  const top = await refreshFeedWindow(current, false, updates);
  assert.equal(top.page.items[0], latest);
  assert.equal(top.deferred, undefined);
  const empty = await refreshFeedWindow(current, true, reader([]));
  assert.deepEqual(empty.page.items, []);
  assert.equal(empty.deferred, undefined);
});
