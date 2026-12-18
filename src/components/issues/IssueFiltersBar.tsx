"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { IssuePriority, IssueType, StatusCategory } from "@prisma/client";
import { PRIORITY_CONFIG, TYPE_CONFIG } from "@/lib/issue-utils";
import { X } from "lucide-react";

type ProjectStatus = { id: string; name: string; category: StatusCategory };
type Member = { id: string; name: string; avatarUrl: string | null };

interface IssueFiltersBarProps {
  members: Member[];
  statuses: ProjectStatus[];
  projectKey: string;
  currentFilters: {
    status?: string;
    priority?: string;
    type?: string;
    assigneeId?: string;
  };
}

export function IssueFiltersBar({ members, statuses, currentFilters }: IssueFiltersBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function updateFilter(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    router.push(`${pathname}?${params.toString()}`);
  }

  function clearAll() {
    router.push(pathname);
  }

  const hasFilters = !!(currentFilters.status || currentFilters.priority || currentFilters.type || currentFilters.assigneeId);

  const selectClass = "px-3 py-2 sm:py-1.5 bg-surface border border-input rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer min-h-[44px] sm:min-h-0 w-full sm:w-auto";

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:flex-wrap">
      <select
        aria-label="Filter by status"
        value={currentFilters.status ?? ""}
        onChange={(e) => updateFilter("status", e.target.value)}
        className={selectClass}
      >
        <option value="">All Statuses</option>
        {statuses.map((s) => (
          <option key={s.id} value={s.name}>{s.name}</option>
        ))}
      </select>

      <select
        aria-label="Filter by priority"
        value={currentFilters.priority ?? ""}
        onChange={(e) => updateFilter("priority", e.target.value)}
        className={selectClass}
      >
        <option value="">All Priorities</option>
        {(Object.keys(PRIORITY_CONFIG) as IssuePriority[]).map((p) => (
          <option key={p} value={p}>{PRIORITY_CONFIG[p].label}</option>
        ))}
      </select>

      <select
        aria-label="Filter by type"
        value={currentFilters.type ?? ""}
        onChange={(e) => updateFilter("type", e.target.value)}
        className={selectClass}
      >
        <option value="">All Types</option>
        {(Object.keys(TYPE_CONFIG) as IssueType[]).map((t) => (
          <option key={t} value={t}>{TYPE_CONFIG[t].label}</option>
        ))}
      </select>

      <select
        aria-label="Filter by assignee"
        value={currentFilters.assigneeId ?? ""}
        onChange={(e) => updateFilter("assigneeId", e.target.value)}
        className={selectClass}
      >
        <option value="">All Assignees</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>{m.name}</option>
        ))}
      </select>

      {hasFilters && (
        <button
          onClick={clearAll}
          className="flex items-center justify-center gap-1 px-3 py-2 sm:py-1.5 text-sm text-muted-foreground hover:text-foreground border border-input rounded-lg hover:bg-surface-active transition-colors min-h-[44px] sm:min-h-0"
        >
          <X className="w-3.5 h-3.5" />
          Clear
        </button>
      )}
    </div>
  );
}
