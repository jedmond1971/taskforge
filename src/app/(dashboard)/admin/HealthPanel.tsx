import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { CheckCircle2, AlertTriangle, CircleSlash } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getAlertConfig } from "@/lib/alerting/config";
import { checkStorageMarker } from "@/lib/storage-marker";
import { logError } from "@/lib/security-events";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Admin health at a glance (UX review #24): the state each admin sub-page
// reports, gathered on the overview so a problem is visible without visiting
// every tab. Rendered inside <Suspense> because the storage check calls the
// bucket, which must never hold up the overview.

type Tone = "ok" | "warn" | "off";
type Row = { label: string; tone: Tone; detail: string; href: string };

const ICON = { ok: CheckCircle2, warn: AlertTriangle, off: CircleSlash } as const;
const COLOR = { ok: "text-success", warn: "text-warning", off: "text-muted-foreground" } as const;

const STORAGE_TIMEOUT_MS = 3000;

async function storageRow(): Promise<Row> {
  const href = "/admin/storage";
  try {
    const status = await Promise.race([
      checkStorageMarker(),
      new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), STORAGE_TIMEOUT_MS)),
    ]);
    if (status === "timeout") return { label: "Storage marker", tone: "warn", detail: "The bucket did not answer in time", href };
    if (status.ok) return { label: "Storage marker", tone: "ok", detail: "Bucket and database match", href };
    if (status.problem === "marker_not_set_up") {
      return { label: "Storage marker", tone: "warn", detail: "Not set up, so the nightly cleanup stops", href };
    }
    return { label: "Storage marker", tone: "warn", detail: "Mismatch: open the Storage tab", href };
  } catch (error) {
    logError("admin/health: checkStorageMarker", error);
    return { label: "Storage marker", tone: "warn", detail: "Could not read the bucket", href };
  }
}

function alertingRow(): Row {
  const cfg = getAlertConfig();
  const href = "/admin/alerting";
  if (!cfg.enabled) return { label: "Owner alerting", tone: "off", detail: "Off", href };
  if (!cfg.ready) return { label: "Owner alerting", tone: "warn", detail: `Missing ${cfg.missing.join(", ")}`, href };
  return { label: "Owner alerting", tone: "ok", detail: "On", href };
}

async function auditRow(): Promise<Row> {
  const last = await prisma.adminAuditLog.findFirst({
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, actorName: true, action: true },
  });
  return {
    label: "Last admin action",
    tone: last ? "ok" : "off",
    detail: last
      ? `${last.actorName}: ${last.action.toLowerCase().replace(/_/g, " ")}, ${formatDistanceToNow(last.createdAt, { addSuffix: true })}`
      : "None recorded yet",
    href: "/admin/audit-log",
  };
}

export async function HealthPanel() {
  const rows = [alertingRow(), ...(await Promise.all([storageRow(), auditRow()]))];
  return (
    <HealthFrame>
      {rows.map((r) => {
        const Icon = ICON[r.tone];
        return (
          <Link
            key={r.label}
            href={r.href}
            className="flex items-center gap-3 px-4 py-3 hover:bg-surface-active transition-colors"
          >
            <Icon className={cn("w-4 h-4 shrink-0", COLOR[r.tone])} aria-hidden="true" />
            <span className="text-sm font-medium text-foreground w-40 shrink-0">{r.label}</span>
            <span className="text-sm text-muted-foreground truncate">{r.detail}</span>
          </Link>
        );
      })}
    </HealthFrame>
  );
}

export function HealthPanelSkeleton() {
  return (
    <HealthFrame>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="h-4 w-4 rounded-full" />
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-4 flex-1" />
        </div>
      ))}
    </HealthFrame>
  );
}

function HealthFrame({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label="Health" className="bg-surface shadow-[var(--shadow-panel)] rounded-xl overflow-hidden">
      <h2 className="px-4 pt-3 pb-2 text-xs font-mono uppercase tracking-wide text-muted-foreground">Health</h2>
      <div className="divide-y divide-border-soft border-t border-border-soft">{children}</div>
    </section>
  );
}
