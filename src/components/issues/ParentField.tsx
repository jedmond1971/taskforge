"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { searchIssuesForParent } from "@/app/(dashboard)/projects/[projectKey]/actions";
import { IssueTypeIcon } from "@/components/icons/IssueTypeIcon";
import type { PickerIssue } from "@/components/issues/ParentPicker";

// Inline parent picker for the create-issue form (UX review #8). It stays inside
// the form instead of opening IssuePickerDialog, because a second modal on top
// of the create dialog fights the dialog's focus trap and outside-click close.
export function ParentField({
  projectKey,
  value,
  onChange,
  disabled,
}: {
  projectKey: string;
  value: PickerIssue | null;
  onChange: (issue: PickerIssue | null) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ query: string; issues: PickerIssue[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const q = query.trim();
    if (!q) return;
    timer.current = setTimeout(async () => {
      try {
        const issues = await searchIssuesForParent(projectKey, q, "");
        setResults({ query: q, issues });
      } catch {
        setResults({ query: q, issues: [] });
      }
    }, 200);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [query, projectKey]);

  const q = query.trim();
  // Typing an exact key ("PL-1") should put that issue first, ahead of
  // newer issues whose keys merely contain it (PL-10, PL-11).
  const exact = q.toUpperCase();
  const issues = q && results?.query === q
    ? [...results.issues].sort((a, b) => Number(b.key === exact) - Number(a.key === exact))
    : [];
  const loading = !!q && results?.query !== q;

  function pick(issue: PickerIssue) {
    onChange(issue);
    setQuery("");
    setOpen(false);
  }

  if (value) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 border border-input rounded-lg text-sm">
        <IssueTypeIcon type={value.type} size={14} />
        <span className="font-mono text-xs text-muted-foreground">{value.key}</span>
        <span className="truncate text-foreground">{value.title}</span>
        <button
          type="button"
          onClick={() => onChange(null)}
          disabled={disabled}
          aria-label="Remove parent"
          title="Remove parent"
          className="ml-auto p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-surface-active"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        type="text"
        role="combobox"
        aria-expanded={open && !!q}
        aria-controls="parent-field-results"
        aria-autocomplete="list"
        value={query}
        disabled={disabled}
        placeholder="Search by key or title (optional)"
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!open || issues.length === 0) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, issues.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          else if (e.key === "Enter") { e.preventDefault(); pick(issues[active]); }
          else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        }}
        className="w-full px-3 py-2 border border-input bg-transparent rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
      />
      {open && q && (
        <ul
          id="parent-field-results"
          role="listbox"
          className="absolute z-10 mt-1 w-full max-h-56 overflow-y-auto rounded-lg bg-popover text-popover-foreground shadow-[var(--shadow-panel)] border border-border-soft py-1"
        >
          {loading && <li className="px-3 py-2 text-xs text-muted-foreground">Searching…</li>}
          {!loading && issues.length === 0 && (
            <li className="px-3 py-2 text-xs text-muted-foreground">No matching issues</li>
          )}
          {issues.map((issue, i) => (
            <li
              key={issue.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(issue); }}
              onMouseEnter={() => setActive(i)}
              className={`flex items-center gap-2 px-3 py-1.5 text-sm cursor-pointer ${i === active ? "bg-surface-active" : ""}`}
            >
              <IssueTypeIcon type={issue.type} size={14} />
              <span className="font-mono text-xs text-muted-foreground">{issue.key}</span>
              <span className="truncate">{issue.title}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
