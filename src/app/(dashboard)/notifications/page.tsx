import { PAGE_WIDTH } from "@/components/ui/page-width";
import Link from "next/link";
import { BellOff } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { getNotifications } from "./actions";
import { NotificationItem } from "@/components/notifications/NotificationItem";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { MarkAllReadButton } from "./MarkAllReadButton";

// Notification basics from UX review #3: a way to clear everything (the
// mark-all action existed but nothing called it) and filters kept in the URL.
const FILTERS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "mentions", label: "Mentions" },
  { key: "assigned", label: "Assigned" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const EMPTY: Record<FilterKey, string> = {
  all: "You'll see mentions, assignments, and updates here.",
  unread: "You're all caught up.",
  mentions: "Nobody has mentioned you yet.",
  assigned: "No assignment notifications.",
};

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  await requireUser();
  const requested = (await searchParams).filter;
  const filter: FilterKey = FILTERS.some((f) => f.key === requested) ? (requested as FilterKey) : "all";

  // At most 100 rows per user (the notification cap), so filtering here is cheap.
  const notifications = await getNotifications();
  const unread = notifications.filter((n) => !n.read).length;
  const shown = notifications.filter((n) => {
    if (filter === "unread") return !n.read;
    if (filter === "mentions") return n.type === "MENTION";
    if (filter === "assigned") return n.type === "ISSUE_ASSIGNED";
    return true;
  });

  return (
    <div className={PAGE_WIDTH.reading}>
      <PageHeader
        title="Notifications"
        subtitle={unread === 0 ? "You're all caught up" : `${unread} unread`}
        actions={<MarkAllReadButton unread={unread} />}
      />

      <nav aria-label="Filter notifications" className="flex gap-1 overflow-x-auto scrollbar-none border-b border-border-soft">
        {FILTERS.map((f) => {
          const active = f.key === filter;
          return (
            <Link
              key={f.key}
              href={f.key === "all" ? "/notifications" : `/notifications?filter=${f.key}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap min-h-[44px] flex items-center gap-1.5",
                active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {f.label}
              {f.key === "unread" && unread > 0 && (
                <span className="rounded-full bg-primary/15 text-primary px-1.5 text-xs font-mono">{unread}</span>
              )}
            </Link>
          );
        })}
      </nav>

      {shown.length === 0 ? (
        <EmptyState icon={BellOff} title={filter === "all" ? "No notifications yet" : "Nothing here"} message={EMPTY[filter]} />
      ) : (
        <div className="bg-surface shadow-[var(--shadow-panel)] rounded-xl divide-y divide-border-soft overflow-hidden">
          {shown.map((n) => (
            <NotificationItem key={n.id} notification={n} />
          ))}
        </div>
      )}
    </div>
  );
}
