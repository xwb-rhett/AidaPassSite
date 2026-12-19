import assert from "node:assert/strict";
import { test } from "node:test";
import { draft } from "./article-fixture.mjs";
import { newsroom } from "./native-newsroom-fixture.mjs";

test("native review images follow the approved and proposed versions, including reviewer revocation and takedown", async (t) => {
  const {
    admin,
    author,
    reviewer,
    reader,
    assign,
    upload,
    write,
    request,
    verifyImage,
  } = await newsroom(t);
  const guest = {};
  const viewers = [guest, reader, author, reviewer, admin];
  const pendingReaders = [author, reviewer, admin];
  const access = async (images, allowed) => {
    for (const path of [images.cover, images.inline]) {
      for (const headers of viewers) {
        await verifyImage(headers, path, allowed.includes(headers) ? 200 : 404);
      }
    }
  };
  const pair = async () => ({
    cover: await upload(author),
    inline: await upload(author),
  });
  const copy = (title, images) =>
    draft(title, {
      cover: images.cover,
      body: title + "正文\n\n![正文图](" + images.inline + ")",
    });
  const checkVersion = (row, images) => {
    assert.equal(row.cover, images.cover);
    assert.ok(row.body.includes(images.inline));
  };

  const initial = await pair();
  const pending = await write(
    author,
    "/api/articles",
    "POST",
    copy("首稿", initial),
    201,
  );
  assert.equal(pending.state, "pending");
  const live = "/api/articles/" + pending.id;
  const review = "/api/reviews/" + pending.id;
  const edit = "/api/profile/articles/" + pending.id;
  const moderate = "/api/operations/articles/" + pending.id;
  const approve = (row, expected = 200) =>
    write(
      reviewer,
      review,
      "POST",
      { version: row.version, decision: "approve" },
      expected,
    );
  const reject = (row) =>
    write(reviewer, review, "POST", {
      version: row.version,
      decision: "reject",
      note: "请核实插图来源",
    });
  const change = (row, action, fields = {}) =>
    write(author, edit, "PATCH", { ...fields, action, version: row.version });

  // Use exactly the same signed-in session before, during and after the grant.
  await access(initial, [author, admin]);
  await assign("reviewer", 0);
  checkVersion(await write(reviewer, review, "GET"), initial);
  await access(initial, pendingReaders);
  await write(guest, live, "GET", undefined, 404);
  await assign("author", 1);
  await write(reviewer, review, "GET", undefined, 403);
  await approve(pending, 403);
  await access(initial, [author, admin]);
  for (const path of [initial.cover, initial.inline]) {
    for (const method of ["GET", "HEAD"]) {
      const denied = await request(reviewer, path, method, undefined, {
        Range: "bytes=0-7",
      });
      assert.equal(denied.status, 404);
      assert.equal(denied.headers.get("content-range"), null);
      assert.match(denied.headers.get("cache-control"), /no-store/);
      await denied.arrayBuffer();
    }
  }
  await assign("reviewer", 2);
  const rejected = await reject(pending);
  assert.equal(rejected.state, "rejected");
  await access(initial, [author]);

  const resubmitted = await change(rejected, "republish");
  await access(initial, pendingReaders);
  const published = await approve(resubmitted);
  checkVersion(await write(guest, live, "GET"), initial);
  await access(initial, viewers);

  const revised = await pair();
  assert.equal(
    new Set([...Object.values(initial), ...Object.values(revised)]).size,
    4,
  );
  const proposal = await change(published, "edit", copy("修订稿", revised));
  assert.equal(proposal.hasPublishedVersion, true);
  checkVersion(await write(guest, live, "GET"), initial);
  checkVersion(await write(reviewer, review, "GET"), revised);
  await access(initial, viewers);
  await access(revised, pendingReaders);

  // A takedown suspends even the author's access to the pending images.
  const held = await write(admin, moderate, "POST", {
    action: "take_down",
    version: proposal.version,
    reason: "核查新旧图文",
  });
  checkVersion(held, initial);
  await write(guest, live, "GET", undefined, 404);
  await write(admin, review, "GET", undefined, 404);
  await access(initial, [admin]);
  await access(revised, []);

  const restored = await write(admin, moderate, "POST", {
    action: "restore",
    version: held.version,
    reason: "仅恢复已审核版本",
  });
  await approve(proposal, 409);
  checkVersion(await write(guest, live, "GET"), initial);
  await access(initial, viewers);
  await access(revised, pendingReaders);
  const current = await write(reviewer, review, "GET");
  assert.equal(current.version, restored.version);
  checkVersion(current, revised);
  const returned = await reject(current);
  assert.equal(returned.hasPublishedVersion, true);
  checkVersion(await write(guest, live, "GET"), initial);
  await access(initial, viewers);
  await access(revised, [author]);
  const submittedAgain = await change(returned, "republish");
  await access(revised, pendingReaders);
  const accepted = await approve(submittedAgain);
  checkVersion(await write(guest, live, "GET"), revised);
  await access(initial, []);
  await access(revised, viewers);

  // Withdrawing the next revision also removes the published version.
  const withdrawn = await pair();
  const updated = await change(accepted, "edit", copy("待撤回稿", withdrawn));
  await access(withdrawn, pendingReaders);
  const draftRow = await change(updated, "withdraw");
  assert.equal(draftRow.state, "draft");
  checkVersion(draftRow, withdrawn);
  await write(guest, live, "GET", undefined, 404);
  await write(reviewer, review, "GET", undefined, 404);
  await access(revised, []);
  await access(withdrawn, [author]);
});
