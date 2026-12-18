import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Shared route-level loading states (UX review #25): every dashboard route shows
// its page shape at once instead of a blank area while the server renders.

export function HeaderSkeleton({ withAction = false }: { withAction?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Skeleton className="h-8 sm:h-9 w-48" />
        <Skeleton className="h-4 w-64 mt-2" />
      </div>
      {withAction && <Skeleton className="h-9 w-28" />}
    </div>
  );
}

export function RowsSkeleton({ rows = 8, avatar = false }: { rows?: number; avatar?: boolean }) {
  return (
    <div className="bg-surface shadow-[var(--shadow-panel)] rounded-xl overflow-hidden">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3 border-b border-border-soft last:border-b-0">
          {avatar && <Skeleton className="h-8 w-8 rounded-full shrink-0" />}
          <Skeleton className="h-4 w-16 shrink-0" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-6 w-20 hidden sm:block" />
          <Skeleton className="h-6 w-24 hidden md:block" />
        </div>
      ))}
    </div>
  );
}

export function PanelsSkeleton({ panels = 2 }: { panels?: number }) {
  return (
    <>
      {Array.from({ length: panels }).map((_, i) => (
        <div key={i} className="bg-surface shadow-[var(--shadow-panel)] rounded-xl p-6 space-y-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-9 w-32" />
        </div>
      ))}
    </>
  );
}

export function FeedSkeleton({ items = 6 }: { items?: number }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: items }).map((_, i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="h-8 w-8 rounded-full shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-4 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Full-page list: heading, optional filter row, then rows. */
export function ListPageSkeleton({
  label,
  filters = 0,
  avatar = false,
  withAction = false,
  className,
}: {
  label: string;
  filters?: number;
  avatar?: boolean;
  withAction?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("space-y-6", className)} aria-busy="true" aria-label={`Loading ${label}`}>
      <HeaderSkeleton withAction={withAction} />
      {filters > 0 && (
        <div className="flex gap-2 flex-wrap">
          {Array.from({ length: filters }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-28" />
          ))}
        </div>
      )}
      <RowsSkeleton avatar={avatar} />
    </div>
  );
}
