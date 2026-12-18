"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { useShortcut } from "@/components/layout/use-shortcut";

// Copies the issue's full URL, for pasting into chat or another issue.
// Shift-click copies just the key ("PL-12"). Y does the same as a click.
export function CopyIssueLink({ issueKey, projectKey }: { issueKey: string; projectKey: string }) {
  const [copied, setCopied] = useState(false);

  function copy(e: React.MouseEvent) {
    void copyText(e.shiftKey);
  }

  async function copyText(keyOnly: boolean) {
    const text = keyOnly
      ? issueKey
      : `${window.location.origin}/projects/${projectKey}/issues/${issueKey}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(keyOnly ? `Copied ${issueKey}` : `Copied link to ${issueKey}`);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy: the browser blocked clipboard access");
    }
  }

  useShortcut("y", () => void copyText(false));

  return (
    <button
      type="button"
      onClick={copy}
      title="Copy link (Y) · Shift-click copies the key"
      aria-label={`Copy link to ${issueKey}`}
      className="p-1 rounded text-muted-foreground/70 hover:text-foreground hover:bg-surface-active transition-colors"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}
