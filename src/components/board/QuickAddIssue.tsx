"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { createIssue } from "@/app/(dashboard)/projects/[projectKey]/actions";
import { markBoardWrite } from "@/lib/board-activity";

// Quick-add at the foot of a board column (UX review #13): type a title, Enter
// creates it in this column's status and keeps the box open for the next one;
// Escape or an empty blur closes it. Everything else uses the full dialog.
export function QuickAddIssue({ projectKey, statusId, statusName }: {
  projectKey: string;
  statusId: string;
  statusName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLTextAreaElement>(null);

  function submit() {
    const trimmed = title.trim();
    if (!trimmed || isPending) return;
    startTransition(async () => {
      try {
        markBoardWrite();
        const created = await createIssue(projectKey, { title: trimmed, statusId });
        markBoardWrite();
        setTitle("");
        toast.success(created?.issue?.key ? `Created ${created.issue.key}` : "Issue created");
        router.refresh();
        requestAnimationFrame(() => inputRef.current?.focus());
      } catch {
        toast.error("Couldn't create the issue");
      }
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-surface-active rounded-md transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
        Add issue
      </button>
    );
  }

  return (
    <div className="bg-surface rounded-lg shadow-[var(--shadow-panel)] p-2">
      <textarea
        ref={inputRef}
        autoFocus
        rows={2}
        value={title}
        disabled={isPending}
        aria-label={`New issue title in ${statusName}`}
        placeholder="What needs doing? Enter to add"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.repeat) {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape") {
            setTitle("");
            setOpen(false);
          }
        }}
        onBlur={() => {
          if (!title.trim() && !isPending) setOpen(false);
        }}
        className="w-full resize-none bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
      />
      <p className="text-[11px] text-muted-foreground">Enter to add · Esc to close</p>
    </div>
  );
}
