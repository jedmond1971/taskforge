"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateComment, deleteComment } from "@/app/(dashboard)/projects/[projectKey]/actions";
import { Pencil, Trash2, Check, X, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { RichTextDisplay } from "@/components/ui/rich-text-display";

type Comment = {
  id: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  author: { id: string; name: string; avatarUrl: string | null };
};

interface CommentThreadProps {
  comments: Comment[];
  projectKey: string;
  currentUserId: string;
}

function timeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(date).toLocaleDateString();
}

function CommentItem({
  comment,
  projectKey,
  isAuthor,
}: {
  comment: Comment;
  projectKey: string;
  isAuthor: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState(comment.body);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    if (!editBody.trim()) return;
    startTransition(async () => {
      try {
        await updateComment(projectKey, comment.id, editBody);
        toast.success("Comment updated");
        setEditing(false);
        router.refresh();
      } catch {
        toast.error("Failed to update comment");
      }
    });
  }

  function handleDelete() {
    setConfirmOpen(true);
  }

  function handleConfirmDelete() {
    startTransition(async () => {
      try {
        await deleteComment(projectKey, comment.id);
        toast.success("Comment deleted");
        router.refresh();
      } catch {
        toast.error("Failed to delete comment");
      }
    });
  }

  const initial = comment.author.name.charAt(0).toUpperCase();

  return (
    <>
    <ConfirmDialog
      open={confirmOpen}
      onOpenChange={setConfirmOpen}
      title="Delete comment?"
      description="This action cannot be undone."
      confirmLabel="Delete"
      onConfirm={handleConfirmDelete}
    />
    <div className="flex gap-3 group animate-fade-in">
      <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center flex-shrink-0 mt-0.5">
        <span className="text-xs text-foreground font-medium">{initial}</span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-sm font-medium text-foreground">{comment.author.name}</span>
          <span className="text-xs text-muted-foreground/70">{timeAgo(comment.createdAt)}</span>
          {comment.updatedAt > comment.createdAt && (
            <span className="text-xs text-muted-foreground/70 italic">(edited)</span>
          )}
          {isAuthor && !editing && (
            <div className="ml-auto flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                onClick={() => setEditing(true)}
                className="p-1 text-muted-foreground/70 hover:text-foreground rounded"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleDelete}
                disabled={isPending}
                className="p-1 text-muted-foreground/70 hover:text-red-500 dark:hover:text-red-400 rounded"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {editing ? (
          <div className="space-y-2">
            <RichTextEditor
              value={editBody}
              onChange={setEditBody}
              placeholder="Edit your comment..."
              minHeight="80px"
              disabled={isPending}
            />
            <div className="flex gap-2">
              <button
                onClick={handleSave}
                disabled={isPending || !editBody.trim()}
                className="flex items-center gap-1 px-3 py-1 bg-primary hover:bg-primary/90 text-primary-foreground text-xs rounded-lg disabled:opacity-50"
              >
                <Check className="w-3 h-3" /> Save
              </button>
              <button
                onClick={() => { setEditBody(comment.body); setEditing(false); }}
                className="flex items-center gap-1 px-3 py-1 text-muted-foreground hover:text-foreground text-xs border border-input rounded-lg"
              >
                <X className="w-3 h-3" /> Cancel
              </button>
            </div>
          </div>
        ) : (
          <RichTextDisplay content={comment.body} />
        )}
      </div>
    </div>
    </>
  );
}

export function CommentThread({ comments, projectKey, currentUserId }: CommentThreadProps) {
  if (comments.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-6">
        <MessageSquare className="w-8 h-8 text-muted-foreground/40" />
        <p className="text-sm text-muted-foreground/70">No comments yet</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {comments.map((comment) => (
        <CommentItem
          key={comment.id}
          comment={comment}
          projectKey={projectKey}
          isAuthor={comment.author.id === currentUserId}
        />
      ))}
    </div>
  );
}
