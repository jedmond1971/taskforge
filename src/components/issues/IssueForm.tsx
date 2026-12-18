"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { StatusCategory, IssuePriority, IssueType } from "@prisma/client";
import { createIssue, updateIssue } from "@/app/(dashboard)/projects/[projectKey]/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { PRIORITY_CONFIG, TYPE_CONFIG } from "@/lib/issue-utils";
import { LabelInput } from "@/components/issues/LabelInput";
import { ParentField } from "@/components/issues/ParentField";
import type { PickerIssue } from "@/components/issues/ParentPicker";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { descriptionTemplate, isUntouchedDescription } from "@/lib/issue-templates";
import { actionErrorMessage } from "@/lib/action-error";

type ProjectStatus = {
  id: string;
  name: string;
  category: StatusCategory;
};

type ProjectMember = {
  user: { id: string; name: string; avatarUrl: string | null };
};

type ExistingIssue = {
  id: string;
  title: string;
  description: string | null;
  statusId: string;
  priority: IssuePriority;
  type: IssueType;
  assigneeId: string | null;
  labels: string[];
  dueDate?: Date | null;
};

interface IssueFormProps {
  projectKey: string;
  members: ProjectMember[];
  statuses: ProjectStatus[];
  issue?: ExistingIssue;
  defaultStatusId?: string;
  parentId?: string | null;
  onSuccess?: () => void;
  onCancel?: () => void;
}

export function IssueForm({
  projectKey,
  members,
  statuses,
  issue,
  defaultStatusId,
  parentId,
  onSuccess,
  onCancel,
}: IssueFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const defaultStatus =
    statuses.find((s) => s.id === (issue?.statusId ?? defaultStatusId)) ??
    statuses.find((s) => s.category === "TODO") ??
    statuses[0];

  const [title, setTitle] = useState(issue?.title ?? "");
  const [description, setDescription] = useState(issue?.description ?? "");
  const [statusId, setStatusId] = useState<string>(defaultStatus?.id ?? "");
  const [priority, setPriority] = useState<IssuePriority>(issue?.priority ?? "MEDIUM");
  const [type, setType] = useState<IssueType>(issue?.type ?? "TASK");
  const [assigneeId, setAssigneeId] = useState<string>(issue?.assigneeId ?? "");
  const [labels, setLabels] = useState<string[]>(issue?.labels ?? []);
  const [dueDate, setDueDate] = useState<string>(
    issue?.dueDate ? new Date(issue.dueDate).toISOString().split("T")[0] : ""
  );
  // "Create another" (UX review #8): after a create, keep the dialog open with
  // type, status, priority, assignee, labels and due date kept, title and
  // description cleared. editorKey remounts the rich-text editor to empty it.
  // Parent picker (UX review #8): only when creating, and only when the caller
  // didn't fix the parent already (the "add child issue" flows pass parentId).
  // "Create another" keeps it, so several children can be added in a row.
  const [parent, setParent] = useState<PickerIssue | null>(null);
  const showParentField = !issue && !parentId;
  const [createAnother, setCreateAnother] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [createdCount, setCreatedCount] = useState(0);

  // Description template per type (UX review #8), creating only. Swapping the
  // type swaps the template while the description is empty or an unfilled
  // template; text the user typed is never replaced.
  function changeType(next: IssueType) {
    setType(next);
    if (issue || !isUntouchedDescription(description)) return;
    setDescription(descriptionTemplate(next));
    setEditorKey((k) => k + 1);
  }

  const selectClass = "w-full px-3 py-2 border border-input bg-transparent rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary";

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) { setError("Title is required"); return; }

    const dueDateValue = dueDate ? new Date(dueDate) : null;

    startTransition(async () => {
      try {
        if (issue) {
          await updateIssue(projectKey, issue.id, {
            title: title.trim(),
            description: description || null,
            statusId,
            priority,
            type,
            assigneeId: assigneeId || null,
            labels,
            dueDate: dueDateValue,
          });
          toast.success("Issue updated");
        } else {
          const created = await createIssue(projectKey, {
            title: title.trim(),
            description: isUntouchedDescription(description) ? undefined : description,
            statusId,
            priority,
            type,
            assigneeId: assigneeId || undefined,
            labels,
            dueDate: dueDateValue ?? undefined,
            parentId: parentId ?? parent?.id ?? null,
          });
          const key = created?.issue?.key;
          toast.success(key ? `Created ${key}` : "Issue created");
          if (createAnother) {
            setTitle("");
            setDescription(descriptionTemplate(type));
            setEditorKey((k) => k + 1);
            setCreatedCount((n) => n + 1);
            router.refresh();
            requestAnimationFrame(() => document.getElementById("issue-form-title")?.focus());
            return;
          }
        }
        onSuccess?.();
        router.refresh();
      } catch (err) {
        toast.error(actionErrorMessage(err, "Something went wrong"));
        setError(actionErrorMessage(err, "Something went wrong"));
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-danger-soft rounded-lg p-3 text-danger text-sm">
          {error}
        </div>
      )}

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">Title *</label>
        <Input
          id="issue-form-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Issue title"
          required
        />
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">Description</label>
        <RichTextEditor
          key={editorKey}
          value={description}
          onChange={setDescription}
          placeholder="Add a description..."
          minHeight="100px"
          disabled={isPending}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Status</label>
          <select
            value={statusId}
            onChange={(e) => setStatusId(e.target.value)}
            className={selectClass}
          >
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Priority</label>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as IssuePriority)}
            className={selectClass}
          >
            {(Object.keys(PRIORITY_CONFIG) as IssuePriority[]).map((p) => (
              <option key={p} value={p}>{PRIORITY_CONFIG[p].label}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Type</label>
          <select
            value={type}
            onChange={(e) => changeType(e.target.value as IssueType)}
            className={selectClass}
          >
            {(Object.keys(TYPE_CONFIG) as IssueType[]).map((t) => (
              <option key={t} value={t}>{TYPE_CONFIG[t].label}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Assignee</label>
          <select
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className={selectClass}
          >
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m.user.id} value={m.user.id}>{m.user.name}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">Due Date</label>
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className={selectClass}
        />
      </div>

      {showParentField && (
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Parent</label>
          <ParentField projectKey={projectKey} value={parent} onChange={setParent} disabled={isPending} />
        </div>
      )}

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-foreground">Labels</label>
        <LabelInput labels={labels} onChange={setLabels} disabled={isPending} />
        <p className="text-xs text-muted-foreground">Type a label and press Enter or comma to add</p>
      </div>

      <div className="flex items-center justify-end gap-2 pt-2">
        {!issue && (
          <label className="mr-auto flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={createAnother}
              onChange={(e) => setCreateAnother(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            Create another
            {createdCount > 0 && <span className="text-xs">({createdCount} created)</span>}
          </label>
        )}
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={isPending}>
          {isPending ? (issue ? "Saving..." : "Creating...") : (issue ? "Save Changes" : "Create Issue")}
        </Button>
      </div>
    </form>
  );
}
