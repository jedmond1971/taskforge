import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { createWorld, destroyWorld, type World } from "./fixtures";
import * as board from "@/lib/board";

/** AIHUB-7: the org message board. Real DB; the service layer is what both the MCP tools and the web UI call. */

let w: World;
beforeAll(async () => { w = await createWorld(); });
afterAll(async () => { await destroyWorld(w); });

const ctx = (u: { id: string; role: string }, orgId: string): board.BoardCtx => ({
  userId: u.id, orgId, isPlatformAdmin: u.role === "ADMIN",
});
const member = () => ctx(w.users.aMember, w.orgA.id);
const owner = () => ctx(w.users.aOwner, w.orgA.id);
const outsider = () => ctx(w.users.bMember, w.orgB.id);

async function reject(p: Promise<unknown>, status?: number) {
  const e = await p.then(() => null, (err) => err);
  expect(e).toBeInstanceOf(board.BoardError);
  if (status) expect(e.status).toBe(status);
}

describe("board: tenancy and attribution", () => {
  it("attributes posts to the authenticated user and keeps orgs apart", async () => {
    const { topic } = await board.createTopic(member(), { title: "Tenancy", body: "hello" });
    expect(topic.author.id).toBe(w.users.aMember.id);

    const read = await board.readTopic(owner(), topic.id);
    expect(read.topic.body).toBe("<p>hello</p>");

    await reject(board.readTopic(outsider(), topic.id), 404);
    await reject(board.postReply(outsider(), topic.id, { body: "nope" }), 404);
    await reject(board.updateTopic(outsider(), topic.id, { pinned: true }), 404);
    const bList = await board.listTopics(outsider());
    expect(bList.topics.find((t) => t.id === topic.id)).toBeUndefined();
  });

  it("rejects a caller who is not an org member even with a valid orgId", async () => {
    await reject(board.listTopics({ userId: w.users.bMember.id, orgId: w.orgA.id }), 403);
    await reject(board.createTopic({ userId: w.users.bMember.id, orgId: w.orgA.id }, { title: "x", body: "y" }), 403);
  });

  it("does not create issues, so issue counts are unaffected", async () => {
    const before = await prisma.issue.count({ where: { project: { orgId: w.orgA.id } } });
    await board.createTopic(member(), { title: "Not an issue", body: "body" });
    expect(await prisma.issue.count({ where: { project: { orgId: w.orgA.id } } })).toBe(before);
  });
});

describe("board: content safety and validation", () => {
  it("sanitizes rich text and refuses empty bodies", async () => {
    const { topic } = await board.createTopic(member(), {
      title: "XSS", body: '<p>hi</p><script>alert(1)</script><img src=x onerror="alert(1)">',
    });
    const read = await board.readTopic(member(), topic.id);
    expect(read.topic.body).not.toMatch(/<script|onerror/i);
    await reject(board.createTopic(member(), { title: "Empty", body: "<script>alert(1)</script>" }));
    await reject(board.createTopic(member(), { title: "  ", body: "x" }));
    await reject(board.postReply(member(), topic.id, { body: "   " }));
  });

  it("only links issues the caller can see in their own org", async () => {
    const ok = await board.createTopic(member(), { title: "Linked", body: "b", linkedIssueKeys: [w.A.issue.key.toLowerCase()] });
    expect(ok.topic.linkedIssueKeys).toEqual([w.A.issue.key]);
    // Real issue, but in another org / a project the caller isn't in.
    await reject(board.createTopic(member(), { title: "Cross", body: "b", linkedIssueKeys: [w.B.issue.key] }));
    await reject(board.createTopic(member(), { title: "Bad", body: "b", linkedIssueKeys: ["not a key"] }));
  });
});

describe("board: idempotency", () => {
  it("returns the original topic/reply for a retried key, including concurrent retries", async () => {
    const key = `topic-${Math.random()}`;
    const results = await Promise.all(
      Array.from({ length: 5 }, () => board.createTopic(member(), { title: "Once", body: "b", idempotencyKey: key }))
    );
    expect(new Set(results.map((r) => r.topic.id)).size).toBe(1);
    expect(await prisma.boardTopic.count({ where: { authorId: w.users.aMember.id, idempotencyKey: key } })).toBe(1);

    const topicId = results[0].topic.id;
    const rkey = `reply-${Math.random()}`;
    const replies = await Promise.all(
      Array.from({ length: 5 }, () => board.postReply(member(), topicId, { body: "r", idempotencyKey: rkey }))
    );
    expect(new Set(replies.map((r) => r.reply.id)).size).toBe(1);
    expect(await prisma.boardReply.count({ where: { topicId } })).toBe(1);
  });

  it("scopes keys to the author", async () => {
    const key = `shared-${Math.random()}`;
    const a = await board.createTopic(member(), { title: "A", body: "b", idempotencyKey: key });
    const b = await board.createTopic(owner(), { title: "B", body: "b", idempotencyKey: key });
    expect(a.topic.id).not.toBe(b.topic.id);
  });
});

describe("board: incremental reading", () => {
  it("pages replies without missing or repeating any, in order", async () => {
    const { topic } = await board.createTopic(member(), { title: "Paging", body: "b" });
    for (let i = 0; i < 7; i++) await board.postReply(i % 2 ? owner() : member(), topic.id, { body: `r${i}` });

    const seen: string[] = [];
    let after: string | undefined;
    for (let guard = 0; guard < 10; guard++) {
      const page = await board.readTopic(member(), topic.id, { after, limit: 3 });
      seen.push(...page.replies.map((r) => r.body));
      if (!page.hasMore) break;
      after = page.nextCursor ?? undefined;
    }
    expect(seen).toEqual(Array.from({ length: 7 }, (_, i) => `<p>r${i}</p>`));
  });

  it("feed mode surfaces replies, status, pin and link changes exactly once each", async () => {
    const { topic } = await board.createTopic(member(), { title: "Feed", body: "b" });
    let cursor = board.encodeCursor(new Date(0), "0");
    // Drain to the present.
    for (;;) {
      const p = await board.listTopics(member(), { after: cursor, limit: 100 });
      cursor = p.nextCursor ?? cursor;
      if (!p.hasMore) break;
    }
    const changed = async () => {
      const p = await board.listTopics(member(), { after: cursor, limit: 100 });
      cursor = p.nextCursor ?? cursor;
      return p.topics.map((t) => t.id);
    };
    expect(await changed()).toEqual([]);

    await board.postReply(owner(), topic.id, { body: "reply" });
    expect(await changed()).toEqual([topic.id]);
    expect(await changed()).toEqual([]);

    await board.updateTopic(member(), topic.id, { linkedIssueKeys: [w.A.issue.key] });
    expect(await changed()).toEqual([topic.id]);
    await board.updateTopic(owner(), topic.id, { pinned: true });
    expect(await changed()).toEqual([topic.id]);
    await board.updateTopic(member(), topic.id, { status: "RESOLVED", decisionSummary: "Done." });
    expect(await changed()).toEqual([topic.id]);
  });

  it("filters by label, status and pinned, and rejects mixed or garbage cursors", async () => {
    const { topic } = await board.createTopic(member(), { title: "Filter me", body: "b", label: "DECISION" });
    const hit = await board.listTopics(member(), { label: "DECISION", status: "OPEN", limit: 100 });
    expect(hit.topics.some((t) => t.id === topic.id)).toBe(true);
    const miss = await board.listTopics(member(), { label: "IDEA", pinned: true, limit: 100 });
    expect(miss.topics.some((t) => t.id === topic.id)).toBe(false);
    await reject(board.listTopics(member(), { after: "garbage" }));
    await reject(board.listTopics(member(), { after: "a", before: "b" }));
    await reject(board.listTopics(member(), { updatedSince: "not a date" }));
    const since = await board.listTopics(member(), { updatedSince: new Date(0).toISOString(), limit: 100 });
    expect(since.topics.some((t) => t.id === topic.id)).toBe(true);
  });
});

describe("board: who may change a topic", () => {
  it("lets the author or an org admin change it, but not another member", async () => {
    const { topic } = await board.createTopic(member(), { title: "Mine", body: "b" });
    const viewer = ctx(w.users.aViewer, w.orgA.id);
    await reject(board.updateTopic(viewer, topic.id, { linkedIssueKeys: [] }), 403);
    await board.updateTopic(member(), topic.id, { linkedIssueKeys: [w.A.issue.key] });
    await board.updateTopic(owner(), topic.id, { status: "ARCHIVED" });
    await reject(board.postReply(member(), topic.id, { body: "late" }), 409);
  });

  it("limits pinning to org admins and platform admins", async () => {
    const { topic } = await board.createTopic(member(), { title: "Pin", body: "b" });
    await reject(board.updateTopic(member(), topic.id, { pinned: true }), 403);
    await board.updateTopic(owner(), topic.id, { pinned: true });
    // aAdmin is an org MEMBER but a platform ADMIN.
    await board.updateTopic(ctx(w.users.aAdmin, w.orgA.id), topic.id, { pinned: false });
  });

  it("requires a decision summary to resolve and keeps it", async () => {
    const { topic } = await board.createTopic(member(), { title: "Resolve", body: "b" });
    await reject(board.updateTopic(member(), topic.id, { status: "RESOLVED" }));
    const { topic: done } = await board.updateTopic(member(), topic.id, { status: "RESOLVED", decisionSummary: "We chose X." });
    expect(done.status).toBe("RESOLVED");
    expect(done.decisionSummary).toBe("We chose X.");
    await reject(board.updateTopic(member(), topic.id, {}));
  });
});

describe("board: notifications", () => {
  it("notifies mentioned members and the topic author, never the poster, and no outsiders", async () => {
    const ids = [w.users.aOwner.id, w.users.aMember.id, w.users.aViewer.id, w.users.bMember.id];
    await prisma.notification.deleteMany({ where: { userId: { in: ids } } });

    const { topic } = await board.createTopic(member(), { title: "Ping", body: "plain, no mentions" });
    expect(await prisma.notification.count({ where: { userId: { in: ids } } })).toBe(0);

    const viewerName = w.users.aViewer.name;
    await board.postReply(owner(), topic.id, { body: `<p>@${viewerName} and @${w.users.bMember.name} please look</p>` });

    const got = async (id: string) => prisma.notification.count({ where: { userId: id } });
    expect(await got(w.users.aViewer.id)).toBe(1);   // mentioned
    expect(await got(w.users.aMember.id)).toBe(1);   // topic author
    expect(await got(w.users.aOwner.id)).toBe(0);    // poster
    expect(await got(w.users.bMember.id)).toBe(0);   // other org: mention ignored

    // Mentioning the topic author gives them one notification, not two.
    await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
    await board.postReply(owner(), topic.id, { body: `<p>@${w.users.aMember.name} thoughts?</p>` });
    expect(await got(w.users.aMember.id)).toBe(1);
  });
});
