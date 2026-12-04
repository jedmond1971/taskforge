"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { createBoardTopic } from "@/app/(dashboard)/message-board/actions";
import { BOARD_LABEL_VALUES, LABEL_TEXT } from "./label-values";

export function NewTopicForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [label, setLabel] = useState<(typeof BOARD_LABEL_VALUES)[number]>("PLANNING");
  const [pending, start] = useTransition();
  // One key per composed topic: a double-click or a retry returns the same topic, not a copy.
  const key = useRef<string>(crypto.randomUUID());
  // TipTap keeps its own document; bumping this remounts it so a posted draft is actually cleared.
  const [editorKey, setEditorKey] = useState(0);

  if (!open) {
    return (
      <Button onClick={() => setOpen(true)}>
        <Plus className="size-4" /> New topic
      </Button>
    );
  }

  const submit = () =>
    start(async () => {
      const r = await createBoardTopic({ title, body, label, idempotencyKey: key.current });
      if (!r.success) return void toast.error(r.error);
      key.current = crypto.randomUUID();
      setTitle("");
      setBody("");
      setEditorKey((n) => n + 1);
      setOpen(false);
      router.push(`/message-board/${r.topicId}`);
    });

  return (
    <div className="bg-surface shadow-[var(--shadow-panel)] rounded-lg p-4 space-y-3">
      <div className="flex gap-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Topic title" maxLength={200} aria-label="Title" />
        <select
          value={label}
          onChange={(e) => setLabel(e.target.value as typeof label)}
          aria-label="Label"
          className="h-9 rounded-md border border-input bg-transparent text-foreground px-2 text-sm"
        >
          {BOARD_LABEL_VALUES.map((l) => (
            <option key={l} value={l}>{LABEL_TEXT[l]}</option>
          ))}
        </select>
      </div>
      <RichTextEditor key={editorKey} value={body} onChange={setBody} placeholder="What do you want to discuss? Use @Name to notify someone." minHeight="120px" />
      <div className="flex gap-2 justify-end">
        <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
        <Button onClick={submit} disabled={pending || !title.trim()}>Post topic</Button>
      </div>
    </div>
  );
}
