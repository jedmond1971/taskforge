import { PAGE_WIDTH } from "@/components/ui/page-width";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pin } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { BoardError, readTopic } from "@/lib/board";
import { RichTextDisplay } from "@/components/ui/rich-text-display";
import { SetPageTitle } from "@/components/layout/PageTitleContext";
import { ReplyForm } from "@/components/message-board/ReplyForm";
import { TopicControls } from "@/components/message-board/TopicControls";
import { LABEL_TEXT, StatusBadge } from "@/components/message-board/labels";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";

const when = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

export default async function TopicPage({ params }: { params: Promise<{ topicId: string }> }) {
  const user = (await requireUser()).user;
  const { topicId } = await params;
  if (!user.orgId) notFound();

  let data;
  try {
    data = await readTopic({ userId: user.id, orgId: user.orgId }, topicId, { limit: 100 });
  } catch (e) {
    if (e instanceof BoardError) notFound();
    throw e;
  }
  const { topic, replies, hasMore } = data;

  const member = await prisma.orgMember.findUnique({
    where: { orgId_userId: { orgId: user.orgId, userId: user.id } },
    select: { role: true },
  });
  const isManager = user.role === "ADMIN" || member?.role === "OWNER" || member?.role === "ADMIN";
  const canEdit = isManager || topic.author.id === user.id;

  // Avatars for the byline. Looked up here rather than added to lib/board's
  // selects, which also shape the MCP tool output.
  const authorIds = Array.from(new Set([topic.author.id, ...replies.map((r) => r.author.id)]));
  const avatars = new Map(
    (await prisma.user.findMany({ where: { id: { in: authorIds } }, select: { id: true, avatarUrl: true } }))
      .map((u) => [u.id, u.avatarUrl])
  );
  const byline = (author: { id: string; name: string }, at: Date) => (
    <span className="inline-flex items-center gap-2">
      <Avatar className="w-5 h-5">
        <AvatarImage src={avatars.get(author.id) ?? undefined} alt="" />
        <AvatarFallback className="bg-primary text-primary-foreground text-[10px] font-semibold">
          {author.name.trim().charAt(0).toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <span><span className="text-foreground font-medium">{author.name}</span> · {when(at)}</span>
    </span>
  );

  return (
    <div className={PAGE_WIDTH.reading}>
      <SetPageTitle title={topic.title} />
      <Link href="/message-board" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Message board
      </Link>

      <header className="space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          {topic.pinned && <Pin className="size-4 text-muted-foreground" aria-label="Pinned" />}
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{topic.title}</h1>
          <span className="font-mono text-xs uppercase text-muted-foreground">{LABEL_TEXT[topic.label]}</span>
          <StatusBadge status={topic.status} />
        </div>
        {topic.linkedIssueKeys.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Linked: {topic.linkedIssueKeys.map((k) => (
              <span key={k} className="font-mono mr-2">{k}</span>
            ))}
          </p>
        )}
        {topic.decisionSummary && (
          <div className="rounded-md bg-success-soft text-success px-3 py-2 text-sm whitespace-pre-wrap">
            <strong>Decision:</strong> {topic.decisionSummary}
          </div>
        )}
        {canEdit && (
          <TopicControls
            topicId={topic.id}
            status={topic.status}
            pinned={topic.pinned}
            canPin={isManager}
            linkedIssueKeys={topic.linkedIssueKeys}
            decisionSummary={topic.decisionSummary}
          />
        )}
      </header>

      <article className="bg-surface shadow-[var(--shadow-panel)] rounded-lg p-4">
        <p className="text-xs text-muted-foreground mb-2">{byline(topic.author, topic.createdAt)}</p>
        <RichTextDisplay content={topic.body} />
      </article>

      <section aria-label="Replies" className="space-y-3">
        {replies.map((r) => (
          <article key={r.id} id={`reply-${r.id}`} className="bg-surface shadow-[var(--shadow-panel)] rounded-lg p-4">
            <p className="text-xs text-muted-foreground mb-2">
              {byline(r.author, r.createdAt)}
              {r.quotedReplyId && (
                <> · replying to <a href={`#reply-${r.quotedReplyId}`} className="underline">earlier reply</a></>
              )}
            </p>
            <RichTextDisplay content={r.body} />
          </article>
        ))}
        {hasMore && <p className="text-sm text-muted-foreground">Showing the first {replies.length} replies.</p>}
      </section>

      {topic.status === "ARCHIVED" ? (
        <p className="text-sm text-muted-foreground">This topic is archived. Reopen it to reply.</p>
      ) : (
        <ReplyForm topicId={topic.id} />
      )}
    </div>
  );
}
