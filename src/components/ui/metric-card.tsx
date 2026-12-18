import Link from "next/link";
import { ChevronRight, LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: string | number;
  icon?: LucideIcon;
  trend?: { direction: "up" | "down" | "flat"; label: string };
  /** When set, the card links to the list behind the number (UX review #2). */
  href?: string;
  className?: string;
}

export function MetricCard({ label, value, icon: Icon, trend, href, className }: MetricCardProps) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {Icon && <Icon className="w-4 h-4 text-muted-foreground" aria-hidden="true" />}
      </div>
      <div className="flex items-end justify-between mt-1">
        <p className="font-mono text-2xl font-semibold text-foreground">{value}</p>
        {href && (
          <ChevronRight
            className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
            aria-hidden="true"
          />
        )}
      </div>
      {trend && <p className="text-xs text-muted-foreground mt-1">{trend.label}</p>}
    </>
  );

  const base = "rounded-[10px] bg-surface shadow-[var(--shadow-panel)] p-4";

  if (href) {
    return (
      <Link
        href={href}
        aria-label={`${label}: ${value}. Open list`}
        className={cn(base, "group block transition-colors hover:bg-surface-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
      >
        {body}
      </Link>
    );
  }

  return <div className={cn(base, className)}>{body}</div>;
}
