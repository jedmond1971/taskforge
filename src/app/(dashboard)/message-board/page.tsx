import { PAGE_WIDTH } from "@/components/ui/page-width";
import Link from "next/link";
import { MessagesSquare, Pin } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BOARD_LABELS, BOARD_STATUSES, listTopics } from "@/lib/board";
import type { BoardLabel, BoardTopicStatus } from "@prisma/client";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { NewTopicForm } from "@/components/message-board/NewTopicForm";
import { LABEL_TEXT, StatusBadge } from "@/components/message-board/labels";

export default async function MessageBoardPage({
  searchParams,
}: {
  searchParams: Promise<{ label?: string; status?: string }>;
}) {
  const user = (await requireUser()).user;
  const sp = await searchParams;
  const label = BOARD_LABELS.find((l) => l === sp.label) as BoardLabel | undefined;
  const status = (BOARD_STATUSES.find((s) => s === sp.status) ?? "OPEN") as BoardTopicStatus;

  const membership = user.orgId
    ? await prisma.orgMember.findUnique({
        where: { orgId_userId: { orgId: user.orgId, userId: user.id } },
        select: { userId: true },
      })
    : null;
  if (!user.orgId || !membership) {
    return <EmptyState icon={MessagesSquare} title="No organization" message="Join an organization to use the message board." />;
  }

  const ctx = { userId: user.id, orgId: user.orgId };
  const [pinned, rest] = await Promise.all([
    listTopics(ctx, { pinned: true, limit: 50, ...(label ? { label } : {}) }),
    listTopics(ctx, { pinned: false, status, limit: 50, ...(label ? { label } : {}) }),
  ]);
  const pinnedTopics = pinned.topics.filter((t) => t.status !== "ARCHIVED");
  const topics = [...pinnedTopics, ...rest.topics];

  const chip = (active: boolean) =>
    `px-2.5 py-1 rounded-md text-xs font-medium border border-border-soft ${active ? "bg-surface-active text-foreground" : "text-muted-foreground hover:bg-surface-active"}`;
  const href = (l?: string, s?: string) => {
    const q = new URLSearchParams();
    if (l) q.set("label", l);
    if (s && s !== "OPEN") q.set("status", s);
    const qs = q.toString();
    return qs ? `/message-board?${qs}` : "/message-board";
  };

  return (
    <div className={PAGE_WIDTH.reading}>
      <PageHeader eyebrow="Org" title="Message board" subtitle="One topic per subject. Read the thread before replying." />
      <NewTopicForm />

      <div className="flex flex-wrap gap-2" aria-label="Filters">
        <Link href={href(undefined, status)} className={chip(!label)}>All labels</Link>
        {BOARD_LABELS.map((l) => (
          <Link key={l} href={href(l, status)} className={chip(label === l)}>{LABEL_TEXT[l]}</Link>
        ))}
        <span className="mx-1 text-border">|</span>
        {BOARD_STATUSES.map((s) => (
          <Link key={s} href={href(label, s)} className={chip(status === s)}>{s.charAt(0) + s.slice(1).toLowerCase()}</Link>
        ))}
      </div>

      {topics.length === 0 ? (
        <EmptyState icon={MessagesSquare} title="No topics" message="Start the first topic above." />
      ) : (
        <ul className="bg-surface shadow-[var(--shadow-panel)] rounded-lg divide-y divide-border-soft overflow-hidden">
          {topics.map((t) => (
            <li key={t.id}>
              <Link href={`/message-board/${t.id}`} className="block px-4 py-3 hover:bg-surface-active">
                <div className="flex items-center gap-2 flex-wrap">
                  {t.pinned && <Pin className="size-3.5 text-muted-foreground" aria-label="Pinned" />}
                  <span className="font-medium text-foreground">{t.title}</span>
                  <span className="font-mono text-xs uppercase text-muted-foreground">{LABEL_TEXT[t.label]}</span>
                  <StatusBadge status={t.status} />
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {t.author.name} · {t.replyCount} {t.replyCount === 1 ? "reply" : "replies"} · active{" "}
                  {t.activityAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
