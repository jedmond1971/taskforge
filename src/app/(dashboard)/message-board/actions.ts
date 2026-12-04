"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import * as board from "@/lib/board";
import type { BoardLabel, BoardTopicStatus } from "@prisma/client";

// Web UI entry points for the org message board (AIHUB-7). Identity and org come from the session,
// never from arguments. Expected failures are returned, not thrown, so production keeps the message.

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

async function boardCtx(): Promise<board.BoardCtx | null> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.orgId) return null;
  return { userId: user.id, orgId: user.orgId, isPlatformAdmin: user.role === "ADMIN" };
}

async function run<T extends object>(fn: (ctx: board.BoardCtx) => Promise<T>): Promise<Result<T>> {
  const ctx = await boardCtx();
  if (!ctx) return { success: false, error: "Unauthorized" };
  try {
    return { success: true, ...(await fn(ctx)) };
  } catch (e) {
    if (e instanceof board.BoardError) return { success: false, error: e.message };
    throw e;
  }
}

export async function createBoardTopic(input: {
  title: string;
  body: string;
  label: BoardLabel;
  idempotencyKey?: string;
}): Promise<Result<{ topicId: string }>> {
  const r = await run(async (ctx) => {
    const { topic } = await board.createTopic(ctx, {
      title: input.title,
      body: input.body,
      label: input.label,
      idempotencyKey: input.idempotencyKey,
    });
    return { topicId: topic.id };
  });
  if (r.success) revalidatePath("/message-board");
  return r;
}

export async function postBoardReply(input: {
  topicId: string;
  body: string;
  quotedReplyId?: string;
  idempotencyKey?: string;
}): Promise<Result> {
  const r = await run(async (ctx) => {
    await board.postReply(ctx, input.topicId, {
      body: input.body,
      quotedReplyId: input.quotedReplyId,
      idempotencyKey: input.idempotencyKey,
    });
    return {};
  });
  if (r.success) revalidatePath(`/message-board/${input.topicId}`);
  return r;
}

export async function updateBoardTopic(input: {
  topicId: string;
  status?: BoardTopicStatus;
  pinned?: boolean;
  decisionSummary?: string | null;
  linkedIssueKeys?: string[];
}): Promise<Result> {
  const { topicId, ...changes } = input;
  const r = await run(async (ctx) => {
    await board.updateTopic(ctx, topicId, changes);
    return {};
  });
  if (r.success) {
    revalidatePath(`/message-board/${topicId}`);
    revalidatePath("/message-board");
  }
  return r;
}
