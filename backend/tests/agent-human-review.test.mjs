import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  asset,
  assets,
  humanReview,
  png,
  publicArticle,
  site,
  statusPath,
  stories,
  submission,
} from "./main-agent-fixture.mjs";

test("freezing the submitting client isolates a restored pending revision and all its assigned reads", async (t) => {
  const {
    call,
    get,
    issue,
    create,
    submit,
    revise,
    assign,
    review,
    decide,
    freeze,
    revoke,
  } = await site(t);
  const first = await issue();
  const published = await decide(await submit(first, await create(first)));
  const live = publicArticle(published);
  await revoke(first.client);
  const writer = await issue({ profileId: first.client.profileId });
  const image = await call(writer, assets, png, 201);
  const pending = await submit(
    writer,
    await revise(writer, published, {
      title: "尚未核对的新版本",
      cover: image.url,
    }),
  );
  const moderation = "/api/operations/articles/" + pending.id;
  const held = await call("admin", moderation, {
    version: pending.version,
    action: "take_down",
    reason: "复核报道",
  });
  const restored = await call("admin", moderation, {
    version: held.version,
    action: "restore",
    reason: "原版可恢复",
  });
  const assistant = await assign(restored);
  const key = randomUUID();
  // Moderation advanced the version twice. The latest actual submitter matters,
  // not an earlier client who published the original on the same profile.
  await freeze("client", first.client.id);
  assert.equal((await get("editor", humanReview(restored))).frozen, false);
  assert.deepEqual((await get(assistant, statusPath)).articleIds, [
    restored.id,
  ]);
  await review(assistant, restored, "approve", 200, { key });
  await get(assistant, asset(image));
  await freeze("client", writer.client.id);
  const current = await get("editor", humanReview(restored));
  assert.equal(current.frozen, true);
  assert.equal(current.version, restored.version);
  const status = await get(assistant, statusPath);
  assert.equal(status.counts.pending, 0);
  assert.deepEqual(status.articleIds, []);
  assert.equal((await get(assistant, stories)).total, 0);
  await get(assistant, submission(restored), 404);
  await get(assistant, asset(image), 404);
  await review(assistant, restored, "approve", 404, { key });
  await decide(restored, "approve", 409);
  await decide(restored, "reject");
  assert.equal((await get(null, live)).title, published.title);
  await get(null, image.url, 404);
});

test("human decisions override opposite advice, and a resubmission starts without the previous recommendation", async (t) => {
  const { issue, create, submit, revise, assign, get, review, decide, revoke } =
    await site(t);
  const writer = await issue();
  const first = await submit(writer, await create(writer));
  const queue = humanReview(first);
  const live = publicArticle(first);
  const assistant = await assign(first);
  const key = randomUUID();
  await review(assistant, first, "approve", 200, { key });
  const rejected = await decide(first, "reject");
  assert.equal(rejected.state, "rejected");
  const returned = await get(writer, submission(first));
  assert.equal(returned.note, "请补充出处");
  await submit(writer, returned, 409);
  await get(null, live, 404);

  const next = await submit(
    writer,
    await revise(writer, returned, {
      title: "追加项目来源",
      sources: ["https://example.org/updated"],
    }),
  );
  assert.deepEqual((await get("editor", queue)).agentNotes, []);
  await decide(first, "approve", 409);
  await review(assistant, first, "approve", 404, { key });
  await revoke(assistant.client);
  const replacement = await assign(next, {
    profileId: assistant.client.profileId,
  });
  await review(assistant, first, "approve", 401, { key });
  await review(replacement, next, "reject");
  const pending = await get("editor", queue);
  assert.equal(pending.version, next.version);
  assert.deepEqual(
    pending.agentNotes.map((note) => [
      note.clientId,
      note.version,
      note.decision,
    ]),
    [[replacement.client.id, next.version, "reject"]],
  );
  assert.equal((await get(writer, submission(first))).note, null);
  await get(null, live, 404);
  await decide(next);
  await get(replacement, submission(first), 404);
  assert.equal((await get(null, live)).title, next.title);
  const final = await get(writer, submission(first));
  assert.deepEqual(
    final.history
      .filter((event) => ["approve", "reject"].includes(event.action))
      .map((event) => [event.action, event.role]),
    [
      ["reject", "reviewer"],
      ["approve", "reviewer"],
    ],
  );
});
