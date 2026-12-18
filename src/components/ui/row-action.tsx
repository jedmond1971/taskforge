import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const TONE = {
  default: "text-muted-foreground hover:text-foreground",
  danger: "text-danger hover:text-danger",
  success: "text-success hover:text-success",
  warning: "text-warning hover:text-warning",
} as const;

/**
 * A table row action with a visible text label on wide screens and the icon
 * alone on narrow ones (UX review #24: admin rows were icon-only, two of them
 * with no accessible name at all). The label is always the accessible name.
 */
export function RowAction({
  icon: Icon,
  label,
  onClick,
  tone = "default",
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  tone?: keyof typeof TONE;
  disabled?: boolean;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn("h-7 gap-1.5 px-2 text-xs font-medium", TONE[tone])}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="hidden xl:inline">{label}</span>
    </Button>
  );
}
