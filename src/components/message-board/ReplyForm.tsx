"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { postBoardReply } from "@/app/(dashboard)/message-board/actions";

export function ReplyForm({ topicId }: { topicId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();
  const key = useRef<string>(crypto.randomUUID());
  // TipTap keeps its own document; bumping this remounts it so a posted draft is actually cleared.
  const [editorKey, setEditorKey] = useState(0);

  const submit = () =>
    start(async () => {
      const r = await postBoardReply({ topicId, body, idempotencyKey: key.current });
      if (!r.success) return void toast.error(r.error);
      key.current = crypto.randomUUID();
      setBody("");
      setEditorKey((n) => n + 1);
      router.refresh();
    });

  return (
    <div className="space-y-2">
      <RichTextEditor key={editorKey} value={body} onChange={setBody} placeholder="Write a reply. Use @Name to notify someone." minHeight="100px" />
      <div className="flex justify-end">
        <Button onClick={submit} disabled={pending || !body.replace(/<[^>]*>/g, "").trim()}>Reply</Button>
      </div>
    </div>
  );
}
