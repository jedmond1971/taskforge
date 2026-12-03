import { prisma } from "@/lib/prisma";
import { Prisma, BoardLabel, BoardTopicStatus } from "@prisma/client";
import { normalizeBody } from "@/app/api/external/v1/_helpers";
import { notificationService } from "@/lib/notifications";

// Org-wide message board (AIHUB-7). Every function takes the caller's identity (userId + orgId) from
// authentication — never from input — and re-checks OrgMember on each call.

export interface BoardCtx {
  userId: string;
  orgId: string;
  /** Platform UserRole.ADMIN. */
  isPlatformAdmin?: boolean;
}

export class BoardError extends Error {
  constructor(
    message: string,
    public status: 400 | 403 | 404 | 409 = 400
  ) {
    super(message);
  }
}

export const BOARD_LABELS = Object.values(BoardLabel);
export const BOARD_STATUSES = Object.values(BoardTopicStatus);

const MAX_TITLE = 200;
const MAX_BODY = 50_000;
const MAX_SUMMARY = 5_000;
const MAX_LINKS = 10;
const MAX_IDEMPOTENCY_KEY = 128;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9]{0,15}-\d{1,9}$/;

async function requireOrgMember(ctx: BoardCtx) {
  const member = await prisma.orgMember.findUnique({
    where: { orgId_userId: { orgId: ctx.orgId, userId: ctx.userId } },
    select: { role: true },
  });
  if (!member) throw new BoardError("Not a member of this organization", 403);
  return member;
}

function clampLimit(limit: number | undefined, fallback = DEFAULT_LIMIT) {
  if (!limit || !Number.isFinite(limit)) return fallback;
  return Math.min(Math.max(Math.floor(limit), 1), MAX_LIMIT);
}

// ---- Cursors: opaque base64url of "<ISO timestamp>|<id>", ordered by (timestamp, id) ----

export function encodeCursor(at: Date, id: string): string {
  return Buffer.from(`${at.toISOString()}|${id}`).toString("base64url");
}

export function decodeCursor(cursor: string): { at: Date; id: string } {
  let raw: string;
  try {
    raw = Buffer.from(cursor, "base64url").toString("utf8");
  } catch {
    throw new BoardError("Invalid cursor");
  }
  const idx = raw.indexOf("|");
  const at = new Date(raw.slice(0, idx));
  const id = raw.slice(idx + 1);
  if (idx < 0 || Number.isNaN(at.getTime()) || !id) throw new BoardError("Invalid cursor");
  return { at, id };
}

function cleanIdempotencyKey(key: string | undefined | null): string | null {
  if (key == null || key === "") return null;
  if (key.length > MAX_IDEMPOTENCY_KEY) throw new BoardError("idempotencyKey is too long");
  return key;
}

function cleanBody(raw: string, field: string): string {
  if (typeof raw !== "string" || !raw.trim()) throw new BoardError(`${field} is required`);
  if (raw.length > MAX_BODY) throw new BoardError(`${field} is too long`);
  const html = normalizeBody(raw);
  // A body that sanitizes down to nothing (e.g. only a <script>) is empty.
  if (!html.replace(/<[^>]*>/g, "").trim() && !/<(img|hr)\b/i.test(html)) {
    throw new BoardError(`${field} is required`);
  }
  return html;
}

// Linked issues must be real and in a project the caller belongs to (in this org).
async function validateIssueKeys(ctx: BoardCtx, keys: string[]): Promise<string[]> {
  const unique = Array.from(new Set(keys.map((k) => k.trim().toUpperCase()).filter(Boolean)));
  if (unique.length > MAX_LINKS) throw new BoardError(`At most ${MAX_LINKS} linked issues`);
  for (const k of unique) {
    if (!ISSUE_KEY_RE.test(k)) throw new BoardError(`Invalid issue key: ${k}`);
  }
  if (unique.length === 0) return [];
  const found = await prisma.issue.findMany({
    where: {
      key: { in: unique },
      project: { orgId: ctx.orgId, members: { some: { userId: ctx.userId } } },
    },
    select: { key: true },
  });
  const ok = new Set(found.map((i) => i.key));
  const missing = unique.filter((k) => !ok.has(k));
  if (missing.length > 0) throw new BoardError(`Issue not found or you are not a member: ${missing.join(", ")}`);
  return unique;
}

function stripHtml(html: string) {
  return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}

// Resolves "@Name" in the post body to org members. Matches the full display name, or a first name
// that is unique among members. Unknown handles are ignored (no error, no existence probing).
async function resolveMentions(orgId: string, bodyHtml: string): Promise<string[]> {
  const text = stripHtml(bodyHtml).toLowerCase();
  if (!text.includes("@")) return [];
  const members = await prisma.orgMember.findMany({
    where: { orgId },
    select: { user: { select: { id: true, name: true } } },
  });
  const firstNameCount = new Map<string, number>();
  for (const m of members) {
    const first = m.user.name.trim().split(/\s+/)[0]?.toLowerCase();
    if (first) firstNameCount.set(first, (firstNameCount.get(first) ?? 0) + 1);
  }
  const hit = new Set<string>();
  for (const m of members) {
    const full = m.user.name.trim().toLowerCase();
    const first = full.split(/\s+/)[0];
    const re = (h: string) => new RegExp(`(^|[^\\w])@${h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`);
    if (re(full).test(text) || (firstNameCount.get(first) === 1 && re(first).test(text))) hit.add(m.user.id);
  }
  return Array.from(hit);
}

const topicSelect = {
  id: true,
  title: true,
  label: true,
  status: true,
  pinned: true,
  decisionSummary: true,
  linkedIssueKeys: true,
  createdAt: true,
  activityAt: true,
  author: { select: { id: true, name: true } },
  _count: { select: { replies: true } },
} satisfies Prisma.BoardTopicSelect;

type TopicRow = Prisma.BoardTopicGetPayload<{ select: typeof topicSelect }>;

function formatTopic(t: TopicRow) {
  const { _count, ...rest } = t;
  return { ...rest, replyCount: _count.replies, cursor: encodeCursor(t.activityAt, t.id) };
}

// ---- Operations ----

export interface ListTopicsInput {
  label?: BoardLabel;
  status?: BoardTopicStatus;
  pinned?: boolean;
  /** Feed mode: topics whose activity is after this cursor, oldest first. Advance after processing each page. */
  after?: string;
  /** Feed mode start for a consumer with no cursor yet: topics with activity after this ISO timestamp. */
  updatedSince?: string;
  /** Browse mode: older page of the newest-first list. */
  before?: string;
  limit?: number;
}

export async function listTopics(ctx: BoardCtx, input: ListTopicsInput = {}) {
  await requireOrgMember(ctx);
  const limit = clampLimit(input.limit);
  if (input.after !== undefined && input.updatedSince !== undefined) throw new BoardError("Use either after or updatedSince, not both");
  const feed = input.after !== undefined || input.updatedSince !== undefined;
  if (feed && input.before !== undefined) throw new BoardError("Use either a feed cursor or before, not both");

  const and: Prisma.BoardTopicWhereInput[] = [];
  let cur: { at: Date; id: string } | null = null;
  if (input.updatedSince !== undefined) {
    const at = new Date(input.updatedSince);
    if (Number.isNaN(at.getTime())) throw new BoardError("updatedSince must be an ISO timestamp");
    cur = { at, id: "" }; // every id sorts after ""
  } else if (input.after !== undefined) cur = decodeCursor(input.after);
  else if (input.before !== undefined) cur = decodeCursor(input.before);
  if (cur) {
    and.push(
      feed
        ? { OR: [{ activityAt: { gt: cur.at } }, { activityAt: cur.at, id: { gt: cur.id } }] }
        : { OR: [{ activityAt: { lt: cur.at } }, { activityAt: cur.at, id: { lt: cur.id } }] }
    );
  }

  const rows = await prisma.boardTopic.findMany({
    where: {
      orgId: ctx.orgId,
      ...(input.label ? { label: input.label } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
      ...(and.length ? { AND: and } : {}),
    },
    orderBy: feed
      ? [{ activityAt: "asc" }, { id: "asc" }]
      : [{ activityAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    select: topicSelect,
  });
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).map(formatTopic);
  return {
    topics: page,
    hasMore,
    // Feed: the high-water mark to pass as `after` next time. Browse: pass as `before`.
    nextCursor: page.length ? page[page.length - 1].cursor : (input.after ?? input.before ?? null),
  };
}

export async function readTopic(ctx: BoardCtx, topicId: string, input: { after?: string; limit?: number } = {}) {
  await requireOrgMember(ctx);
  const topic = await prisma.boardTopic.findFirst({
    where: { id: topicId, orgId: ctx.orgId },
    select: { ...topicSelect, body: true },
  });
  if (!topic) throw new BoardError("Topic not found", 404);

  const limit = clampLimit(input.limit, 50);
  const cur = input.after ? decodeCursor(input.after) : null;
  const rows = await prisma.boardReply.findMany({
    where: {
      topicId,
      ...(cur
        ? { OR: [{ createdAt: { gt: cur.at } }, { createdAt: cur.at, id: { gt: cur.id } }] }
        : {}),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: limit + 1,
    select: {
      id: true,
      body: true,
      quotedReplyId: true,
      createdAt: true,
      author: { select: { id: true, name: true } },
    },
  });
  const hasMore = rows.length > limit;
  const replies = rows.slice(0, limit).map((r) => ({ ...r, cursor: encodeCursor(r.createdAt, r.id) }));
  const { body, ...rest } = topic;
  return {
    topic: { ...formatTopic(rest as TopicRow), body },
    replies,
    hasMore,
    nextCursor: replies.length ? replies[replies.length - 1].cursor : (input.after ?? null),
  };
}

function isUniqueViolation(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

export interface CreateTopicInput {
  title: string;
  body: string;
  label?: BoardLabel;
  linkedIssueKeys?: string[];
  idempotencyKey?: string;
}

export async function createTopic(ctx: BoardCtx, input: CreateTopicInput) {
  await requireOrgMember(ctx);
  const title = (input.title ?? "").trim();
  if (!title) throw new BoardError("title is required");
  if (title.length > MAX_TITLE) throw new BoardError(`title must be at most ${MAX_TITLE} characters`);
  if (input.label && !BOARD_LABELS.includes(input.label)) throw new BoardError("Invalid label");
  const body = cleanBody(input.body, "body");
  const idempotencyKey = cleanIdempotencyKey(input.idempotencyKey);
  const linkedIssueKeys = await validateIssueKeys(ctx, input.linkedIssueKeys ?? []);

  if (idempotencyKey) {
    const existing = await prisma.boardTopic.findUnique({
      where: { authorId_idempotencyKey: { authorId: ctx.userId, idempotencyKey } },
      select: { ...topicSelect, orgId: true },
    });
    if (existing) {
      if (existing.orgId !== ctx.orgId) throw new BoardError("idempotencyKey already used", 409);
      return { topic: formatTopic(existing), duplicate: true };
    }
  }

  try {
    const created = await prisma.boardTopic.create({
      data: {
        orgId: ctx.orgId,
        authorId: ctx.userId,
        title,
        body,
        label: input.label ?? BoardLabel.PLANNING,
        linkedIssueKeys,
        idempotencyKey,
      },
      select: topicSelect,
    });
    await notifyMentions(ctx, body, title);
    return { topic: formatTopic(created), duplicate: false };
  } catch (e) {
    // Concurrent retry with the same key: return the winner instead of a duplicate or a 500.
    if (idempotencyKey && isUniqueViolation(e)) {
      const existing = await prisma.boardTopic.findUnique({
        where: { authorId_idempotencyKey: { authorId: ctx.userId, idempotencyKey } },
        select: topicSelect,
      });
      if (existing) return { topic: formatTopic(existing), duplicate: true };
    }
    throw e;
  }
}

export interface PostReplyInput {
  body: string;
  quotedReplyId?: string;
  idempotencyKey?: string;
}

export async function postReply(ctx: BoardCtx, topicId: string, input: PostReplyInput) {
  await requireOrgMember(ctx);
  const topic = await prisma.boardTopic.findFirst({
    where: { id: topicId, orgId: ctx.orgId },
    select: { id: true, title: true, status: true, authorId: true },
  });
  if (!topic) throw new BoardError("Topic not found", 404);
  if (topic.status === BoardTopicStatus.ARCHIVED) throw new BoardError("Topic is archived", 409);

  const body = cleanBody(input.body, "body");
  const idempotencyKey = cleanIdempotencyKey(input.idempotencyKey);
  if (input.quotedReplyId) {
    const quoted = await prisma.boardReply.findFirst({
      where: { id: input.quotedReplyId, topicId },
      select: { id: true },
    });
    if (!quoted) throw new BoardError("quotedReplyId is not a reply on this topic");
  }

  const formatReply = (r: { id: string; body: string; quotedReplyId: string | null; createdAt: Date; author: { id: string; name: string } }) => ({
    ...r,
    cursor: encodeCursor(r.createdAt, r.id),
  });
  const replySelect = {
    id: true,
    body: true,
    quotedReplyId: true,
    createdAt: true,
    author: { select: { id: true, name: true } },
  } as const;

  if (idempotencyKey) {
    const existing = await prisma.boardReply.findUnique({
      where: { authorId_idempotencyKey: { authorId: ctx.userId, idempotencyKey } },
      select: { ...replySelect, topicId: true },
    });
    if (existing) {
      if (existing.topicId !== topicId) throw new BoardError("idempotencyKey already used", 409);
      return { reply: formatReply(existing), duplicate: true };
    }
  }

  try {
    const reply = await prisma.$transaction(async (tx) => {
      const r = await tx.boardReply.create({
        data: { topicId, authorId: ctx.userId, body, quotedReplyId: input.quotedReplyId ?? null, idempotencyKey },
        select: replySelect,
      });
      // Reply time is the topic's new activity time, so the feed cursor and the thread agree.
      await tx.boardTopic.update({ where: { id: topicId }, data: { activityAt: r.createdAt } });
      return r;
    });
    const mentioned = await resolveMentions(ctx.orgId, body);
    await notificationService.boardActivity({
      userIds: Array.from(new Set([...mentioned, topic.authorId])),
      message: `New reply on the board: ${topic.title}`,
      actorId: ctx.userId,
    });
    return { reply: formatReply(reply), duplicate: false };
  } catch (e) {
    if (idempotencyKey && isUniqueViolation(e)) {
      const existing = await prisma.boardReply.findUnique({
        where: { authorId_idempotencyKey: { authorId: ctx.userId, idempotencyKey } },
        select: replySelect,
      });
      if (existing) return { reply: formatReply(existing), duplicate: true };
    }
    throw e;
  }
}

async function notifyMentions(ctx: BoardCtx, bodyHtml: string, title: string) {
  const mentioned = await resolveMentions(ctx.orgId, bodyHtml);
  if (mentioned.length === 0) return;
  await notificationService.boardActivity({
    userIds: mentioned,
    message: `You were mentioned on the board: ${title}`,
    actorId: ctx.userId,
  });
}

export interface UpdateTopicInput {
  status?: BoardTopicStatus;
  pinned?: boolean;
  linkedIssueKeys?: string[];
  decisionSummary?: string | null;
}

/**
 * Author, org OWNER/ADMIN or platform admin may change status, links and the decision summary.
 * Pinning is limited to org OWNER/ADMIN and platform admins (design: AIs never change another
 * party's topic, and pin is for enduring announcements).
 */
export async function updateTopic(ctx: BoardCtx, topicId: string, input: UpdateTopicInput) {
  const member = await requireOrgMember(ctx);
  const topic = await prisma.boardTopic.findFirst({
    where: { id: topicId, orgId: ctx.orgId },
    select: { id: true, authorId: true, status: true, decisionSummary: true },
  });
  if (!topic) throw new BoardError("Topic not found", 404);

  const isManager = ctx.isPlatformAdmin === true || member.role === "OWNER" || member.role === "ADMIN";
  if (topic.authorId !== ctx.userId && !isManager) {
    throw new BoardError("Only the topic's author or an organization admin can change it", 403);
  }
  if (input.pinned !== undefined && !isManager) {
    throw new BoardError("Only an organization admin can pin or unpin topics", 403);
  }
  if (input.status && !BOARD_STATUSES.includes(input.status)) throw new BoardError("Invalid status");

  const data: Prisma.BoardTopicUpdateInput = {};
  if (input.pinned !== undefined) data.pinned = input.pinned;
  if (input.linkedIssueKeys !== undefined) data.linkedIssueKeys = await validateIssueKeys(ctx, input.linkedIssueKeys);

  let summary = topic.decisionSummary;
  if (input.decisionSummary !== undefined) {
    const s = input.decisionSummary === null ? "" : input.decisionSummary.trim();
    if (s.length > MAX_SUMMARY) throw new BoardError(`decisionSummary must be at most ${MAX_SUMMARY} characters`);
    summary = s || null;
    data.decisionSummary = summary;
  }
  if (input.status) {
    if (input.status === BoardTopicStatus.RESOLVED && !summary) {
      throw new BoardError("A decisionSummary is required to resolve a topic");
    }
    data.status = input.status;
  }
  if (Object.keys(data).length === 0) throw new BoardError("Nothing to update");

  // Any visible change counts as activity so feed readers see it.
  data.activityAt = new Date();
  const updated = await prisma.boardTopic.update({ where: { id: topicId }, data, select: topicSelect });
  return { topic: formatTopic(updated) };
}
