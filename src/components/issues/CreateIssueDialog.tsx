"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { IssueForm } from "./IssueForm";
import {
  getProjectMembers,
  getProjectStatuses,
} from "@/app/(dashboard)/projects/[projectKey]/actions";
import { getCreateIssueProjects } from "@/app/(dashboard)/projects/create-issue-actions";
import { StatusCategory } from "@prisma/client";

type Member = { id: string; name: string; avatarUrl: string | null };
type ProjectStatus = { id: string; name: string; category: StatusCategory };
type ProjectOption = { key: string; name: string };

interface CreateIssueDialogProps {
  /** The project to create in. Null (header outside a project) shows a project picker. */
  projectKey: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultStatusId?: string;
  parentId?: string | null;
}

export function CreateIssueDialog({
  projectKey,
  open,
  onOpenChange,
  defaultStatusId,
  parentId,
}: CreateIssueDialogProps) {
  const [members, setMembers] = useState<{ user: Member }[]>([]);
  const [statuses, setStatuses] = useState<ProjectStatus[]>([]);
  const [projects, setProjects] = useState<ProjectOption[] | null>(null);
  const [pickedKey, setPickedKey] = useState<string | null>(null);

  // Outside a project the picker defaults to the most recently updated project.
  const effectiveKey = projectKey ?? pickedKey ?? projects?.[0]?.key ?? null;

  useEffect(() => {
    if (!open || projectKey) return;
    getCreateIssueProjects().then(setProjects).catch(() => setProjects([]));
  }, [open, projectKey]);

  useEffect(() => {
    if (!open || !effectiveKey) return;
    getProjectMembers(effectiveKey).then(setMembers).catch(() => setMembers([]));
    getProjectStatuses(effectiveKey).then(setStatuses).catch(() => setStatuses([]));
  }, [open, effectiveKey]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-zinc-900 dark:text-zinc-100">
            {parentId ? "Create Sub-Issue" : "Create Issue"}
          </DialogTitle>
        </DialogHeader>
        {!projectKey && (
          <div className="space-y-1.5">
            <label htmlFor="create-issue-project" className="text-sm font-medium text-foreground">
              Project
            </label>
            <select
              id="create-issue-project"
              value={effectiveKey ?? ""}
              onChange={(e) => {
                setPickedKey(e.target.value);
                setMembers([]);
                setStatuses([]);
              }}
              disabled={!projects || projects.length === 0}
              className="w-full h-9 rounded-lg border border-input bg-transparent text-foreground px-3 text-sm"
            >
              {projects === null && <option value="">Loading projects…</option>}
              {projects?.length === 0 && <option value="">You have no open projects</option>}
              {projects?.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name} ({p.key})
                </option>
              ))}
            </select>
          </div>
        )}
        {effectiveKey && (
          <IssueForm
            // Remount per project so status and assignee defaults come from the chosen one.
            key={effectiveKey}
            projectKey={effectiveKey}
            members={members}
            statuses={statuses}
            defaultStatusId={defaultStatusId}
            parentId={parentId}
            onSuccess={() => onOpenChange(false)}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
