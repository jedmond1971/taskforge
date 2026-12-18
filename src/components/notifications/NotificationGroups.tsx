"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { threadByIssue, type NotificationThread } from "@/lib/notification-threads";
import { NotificationItem, type NotificationItemData } from "./NotificationItem";
import { useHydrated } from "@/lib/local-pref";
import { dayBucket, DAY_BUCKET_LABEL, type DayBucket } from "@/lib/day-buckets";

// The notifications page grouped under Today / Yesterday / This week / Older
// (UX review #3). Buckets use the reader's local date, which the server can't
// know, so the server render and hydration show one flat list and the
// headings appear once hydrated.
export function NotificationGroups({ notifications }: { notifications: NotificationItemData[] }) {
  const hydrated = useHydrated();

  const groups: { bucket: DayBucket | null; items: NotificationItemData[] }[] = [];
  const now = new Date();
  for (const n of notifications) {
    const bucket = hydrated ? dayBucket(new Date(n.createdAt), now) : null;
    const last = groups[groups.length - 1];
    if (last && last.bucket === bucket) last.items.push(n);
    else groups.push({ bucket, items: [n] });
  }

  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.bucket ?? "all"} aria-label={g.bucket ? DAY_BUCKET_LABEL[g.bucket] : undefined}>
          {g.bucket && (
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 px-1">
              {DAY_BUCKET_LABEL[g.bucket]}
            </h2>
          )}
          <div className="bg-surface shadow-[var(--shadow-panel)] rounded-xl divide-y divide-border-soft overflow-hidden">
            {threadByIssue(g.items).map((t) => (
              <ThreadRow key={t.lead.id} thread={t} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// One issue's notifications within a day: the newest shows, earlier ones fold
// behind a toggle that says how many there are and how many are unread.
function ThreadRow({ thread }: { thread: NotificationThread<NotificationItemData> }) {
  const [expanded, setExpanded] = useState(false);
  const { lead, earlier } = thread;
  if (earlier.length === 0) return <NotificationItem notification={lead} />;

  const unread = earlier.filter((n) => !n.read).length;
  return (
    <div>
      <NotificationItem notification={lead} />
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex items-center gap-1 w-full pl-[52px] pr-3 pb-2 -mt-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className={`w-3 h-3 transition-transform ${expanded ? "rotate-90" : ""}`} aria-hidden />
        {earlier.length} earlier on {lead.issue?.key}
        {unread > 0 && <span className="text-primary">· {unread} unread</span>}
      </button>
      {expanded && (
        <div className="border-t border-border-soft bg-surface-raised/40">
          {earlier.map((n) => (
            <NotificationItem key={n.id} notification={n} />
          ))}
        </div>
      )}
    </div>
  );
}
