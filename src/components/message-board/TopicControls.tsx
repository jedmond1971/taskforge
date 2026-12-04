"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { updateBoardTopic } from "@/app/(dashboard)/message-board/actions";

interface Props {
  topicId: string;
  status: "OPEN" | "RESOLVED" | "ARCHIVED";
  pinned: boolean;
  canPin: boolean;
  linkedIssueKeys: string[];
  decisionSummary: string | null;
}

export function TopicControls({ topicId, status, pinned, canPin, linkedIssueKeys, decisionSummary }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [resolving, setResolving] = useState(false);
  const [summary, setSummary] = useState(decisionSummary ?? "");
  const [links, setLinks] = useState(linkedIssueKeys.join(", "));

  const apply = (changes: Parameters<typeof updateBoardTopic>[0], done?: () => void) =>
    start(async () => {
      const r = await updateBoardTopic(changes);
      if (!r.success) return void toast.error(r.error);
      done?.();
      router.refresh();
    });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {status === "OPEN" ? (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => setResolving((v) => !v)}>Resolve…</Button>
        ) : (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => apply({ topicId, status: "OPEN" })}>Reopen</Button>
        )}
        {status !== "ARCHIVED" && (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => apply({ topicId, status: "ARCHIVED" })}>Archive</Button>
        )}
        {canPin && (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => apply({ topicId, pinned: !pinned })}>
            {pinned ? "Unpin" : "Pin"}
          </Button>
        )}
      </div>

      {resolving && (
        <div className="space-y-2">
          <textarea
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Decision summary (required to resolve)"
            rows={3}
            maxLength={5000}
            className="w-full rounded-md border border-input bg-transparent text-foreground p-2 text-sm"
          />
          <Button size="sm" disabled={pending || !summary.trim()} onClick={() => apply({ topicId, status: "RESOLVED", decisionSummary: summary }, () => setResolving(false))}>
            Resolve topic
          </Button>
        </div>
      )}

      <form
        className="flex gap-2 items-center"
        onSubmit={(e) => {
          e.preventDefault();
          apply({ topicId, linkedIssueKeys: links.split(/[,\s]+/).filter(Boolean) });
        }}
      >
        <input
          value={links}
          onChange={(e) => setLinks(e.target.value)}
          placeholder="Linked issues, e.g. AIHUB-2, JFR-10"
          aria-label="Linked issues"
          className="h-8 flex-1 rounded-md border border-input bg-transparent text-foreground px-2 text-sm font-mono"
        />
        <Button type="submit" variant="outline" size="sm" disabled={pending}>Save links</Button>
      </form>
    </div>
  );
}
