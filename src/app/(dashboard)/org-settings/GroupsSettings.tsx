"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Users, X } from "lucide-react";
import type { Permission } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import {
  listGroups,
  getOrgProjectsForGroups,
  searchOrgMembersForGroup,
  createGroup,
  renameGroup,
  deleteGroup,
  addGroupMember,
  removeGroupMember,
  setGroupPermission,
  removeGroupPermission,
  type GroupRow,
} from "./group-actions";

// ─── Constants ────────────────────────────────────────────────────────────────

type OrgProject = { id: string; name: string; key: string };

const PROJECT_SCOPED_PERMISSIONS: Permission[] = [
  "PROJECT_DELETE",
  "PROJECT_EDIT_SETTINGS",
  "PROJECT_MANAGE_MEMBERS",
  "ISSUE_EDIT",
  "SPRINT_MANAGE",
];
const ORG_SCOPED_PERMISSIONS: Permission[] = ["ORG_MANAGE_CUSTOM_FIELDS", "ORG_MANAGE_API_KEYS"];

const PERMISSION_LABELS: Record<Permission, string> = {
  PROJECT_DELETE: "Delete project",
  PROJECT_EDIT_SETTINGS: "Edit project settings",
  PROJECT_MANAGE_MEMBERS: "Manage project members",
  ISSUE_EDIT: "Edit issues",
  SPRINT_MANAGE: "Manage sprints",
  ORG_MANAGE_CUSTOM_FIELDS: "Manage custom fields",
  ORG_MANAGE_API_KEYS: "Manage API keys",
};

// ─── Group Name Dialog (create / rename) ───────────────────────────────────────

function GroupNameDialog({
  open,
  onOpenChange,
  orgId,
  group,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  group: GroupRow | null;
  onSaved: () => void;
}) {
  const isEdit = group !== null;
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  // Reset the name each time the dialog opens (or switches group), adjusted during render.
  const openKey = open ? `open:${group?.id ?? "new"}` : "closed";
  const [seenKey, setSeenKey] = useState("closed"); // so a dialog mounted already open still fills in
  if (seenKey !== openKey) {
    setSeenKey(openKey);
    if (open) setName(group?.name ?? "");
  }

  async function handleSubmit() {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const result = isEdit
        ? await renameGroup(orgId, group.id, name)
        : await createGroup(orgId, name);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(isEdit ? "Group renamed" : "Group created");
      onOpenChange(false);
      onSaved();
    } catch {
      toast.error("Failed to save group");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Rename group" : "Create group"}</DialogTitle>
          <DialogDescription>
            Groups grant extra permissions to specific people on top of their existing role —
            they never grant access to a project someone isn&apos;t already a member of.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Group name</label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.repeat && name.trim()) handleSubmit();
            }}
            placeholder="e.g. QA Leads, Contractors"
            autoFocus
          />
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={saving || !name.trim()}
          >
            {saving ? "Saving..." : isEdit ? "Save" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Group Detail Dialog (members + permissions) ───────────────────────────────

function GroupDetailDialog({
  open,
  onOpenChange,
  orgId,
  group,
  projects,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  group: GroupRow | null;
  projects: OrgProject[];
  onChanged: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; email: string }[]>([]);
  const [searching, setSearching] = useState(false);
  // The query the current results answer; until it matches, the list shows "Searching".
  const [answeredFor, setAnsweredFor] = useState("");
  const [busy, setBusy] = useState(false);

  // Clear the search when the dialog closes, adjusted during render.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setQuery("");
      setResults([]);
    }
  }

  useEffect(() => {
    // An empty query shows no results (derived below), so there is nothing to fetch.
    if (!open || !group || !query.trim()) return;
    let cancelled = false;
    const timeout = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await searchOrgMembersForGroup(orgId, group.id, query);
        if (!cancelled) {
          setResults(data);
          setAnsweredFor(query);
        }
      } catch {
        if (!cancelled) {
          setAnsweredFor(query);
          toast.error("Search failed");
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [open, group, orgId, query]);

  const shown = query.trim() ? results : [];

  if (!group) return null;

  async function handleAddMember(userId: string) {
    if (!group) return;
    setBusy(true);
    try {
      const result = await addGroupMember(orgId, group.id, userId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setQuery("");
      setResults([]);
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveMember(userId: string) {
    if (!group) return;
    setBusy(true);
    try {
      const result = await removeGroupMember(orgId, group.id, userId);
      if (!result.success) toast.error(result.error);
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleOrgWide(permission: Permission, grantId: string | null) {
    if (!group) return;
    setBusy(true);
    try {
      const result = grantId
        ? await removeGroupPermission(orgId, grantId)
        : await setGroupPermission(orgId, group.id, permission, null);
      if (!result.success) toast.error(result.error);
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleProject(permission: Permission, projectId: string, grantId: string | null) {
    if (!group) return;
    setBusy(true);
    try {
      const result = grantId
        ? await removeGroupPermission(orgId, grantId)
        : await setGroupPermission(orgId, group.id, permission, projectId);
      if (!result.success) toast.error(result.error);
      await onChanged();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{group.name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Members */}
          <div className="space-y-2">
            <h4 className="text-sm font-medium text-foreground">Members</h4>
            {group.members.length === 0 ? (
              <p className="text-xs text-muted-foreground">No members yet.</p>
            ) : (
              <div className="space-y-1">
                {group.members.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-active"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-foreground truncate">{m.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{m.email}</p>
                    </div>
                    <button
                      onClick={() => handleRemoveMember(m.userId)}
                      disabled={busy}
                      className="p-1 text-muted-foreground hover:text-danger transition-colors flex-shrink-0"
                      title="Remove from group"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="relative">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Add an organization member by name or email..."
              />
              {query.trim() && (
                <div className="mt-1 rounded-lg border border-border-soft divide-y divide-border-soft max-h-40 overflow-y-auto">
                  {searching || answeredFor !== query ? (
                    <p className="px-3 py-2 text-xs text-muted-foreground">Searching...</p>
                  ) : shown.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-muted-foreground">No matching org members</p>
                  ) : (
                    shown.map((u) => (
                      <button
                        key={u.id}
                        onClick={() => handleAddMember(u.id)}
                        disabled={busy}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-surface-active"
                      >
                        <span className="text-foreground">{u.name}</span>{" "}
                        <span className="text-muted-foreground text-xs">{u.email}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Permissions */}
          <div className="space-y-3">
            <h4 className="text-sm font-medium text-foreground">Permissions</h4>

            {ORG_SCOPED_PERMISSIONS.map((permission) => {
              const grant = group.grants.find((g) => g.permission === permission);
              return (
                <label
                  key={permission}
                  className="flex items-center gap-2.5 cursor-pointer rounded-md px-2 py-1.5 hover:bg-surface-active"
                >
                  <input
                    type="checkbox"
                    checked={!!grant}
                    disabled={busy}
                    onChange={() => handleToggleOrgWide(permission, grant?.id ?? null)}
                    className="accent-primary"
                  />
                  <span className="text-sm text-foreground">
                    {PERMISSION_LABELS[permission]}
                  </span>
                  <span className="text-xs text-muted-foreground ml-auto">Org-wide</span>
                </label>
              );
            })}

            {PROJECT_SCOPED_PERMISSIONS.map((permission) => {
              const orgWideGrant = group.grants.find(
                (g) => g.permission === permission && g.projectId === null
              );
              const projectGrants = group.grants.filter(
                (g) => g.permission === permission && g.projectId !== null
              );
              return (
                <div key={permission} className="space-y-1 rounded-lg border border-border-soft p-2">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={!!orgWideGrant}
                      disabled={busy}
                      onChange={() => handleToggleOrgWide(permission, orgWideGrant?.id ?? null)}
                      className="accent-primary"
                    />
                    <span className="text-sm text-foreground">
                      {PERMISSION_LABELS[permission]}
                    </span>
                    <span className="text-xs text-muted-foreground ml-auto">All projects</span>
                  </label>

                  {!orgWideGrant && projects.length > 0 && (
                    <div className="pl-6 space-y-1">
                      {projects.map((project) => {
                        const projectGrant = projectGrants.find((g) => g.projectId === project.id);
                        return (
                          <label
                            key={project.id}
                            className="flex items-center gap-2.5 cursor-pointer rounded-md px-1 py-1 hover:bg-surface-active"
                          >
                            <input
                              type="checkbox"
                              checked={!!projectGrant}
                              disabled={busy}
                              onChange={() =>
                                handleToggleProject(permission, project.id, projectGrant?.id ?? null)
                              }
                              className="accent-primary"
                            />
                            <span className="text-xs text-muted-foreground">
                              {project.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function GroupsSettings({ orgId }: { orgId: string }) {
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [projects, setProjects] = useState<OrgProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [nameDialogOpen, setNameDialogOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<GroupRow | null>(null);
  const [managingGroupId, setManagingGroupId] = useState<string | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<GroupRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const hasFetched = useRef(false);

  async function loadData() {
    try {
      const [fetchedGroups, fetchedProjects] = await Promise.all([
        listGroups(orgId),
        getOrgProjectsForGroups(orgId),
      ]);
      setGroups(fetchedGroups);
      setProjects(fetchedProjects);
    } catch {
      toast.error("Failed to load groups");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!hasFetched.current) {
      hasFetched.current = true;
      loadData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDelete() {
    if (!deletingGroup) return;
    setDeleting(true);
    try {
      const result = await deleteGroup(orgId, deletingGroup.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Group deleted");
      setDeletingGroup(null);
      await loadData();
    } finally {
      setDeleting(false);
    }
  }

  const managingGroup = groups.find((g) => g.id === managingGroupId) ?? null;

  if (loading) {
    return (
      <div className="space-y-2 animate-pulse">
        {[1, 2].map((i) => (
          <div key={i} className="h-16 bg-surface-active rounded-lg" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-medium text-foreground mb-1">Groups</h3>
          <p className="text-xs text-muted-foreground">
            Grant specific people extra permissions without changing their role. A group can
            only boost someone who&apos;s already a member — it never grants new access on its own.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingGroup(null);
            setNameDialogOpen(true);
          }}
          size="sm"
          className="flex-shrink-0"
        >
          <Plus className="size-3.5 mr-1" />
          New group
        </Button>
      </div>

      {groups.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border">
          <EmptyState
            icon={Users}
            title="No groups yet"
            message="Create a group to grant extra permissions to specific people."
            className="py-12"
          />
        </div>
      ) : (
        <div className="divide-y divide-border-soft rounded-xl border border-border-soft overflow-hidden">
          {groups.map((group) => (
            <div
              key={group.id}
              className="flex items-center gap-3 px-4 py-3 bg-surface"
            >
              <div className="flex-1 min-w-0 space-y-0.5">
                <span className="text-sm font-medium text-foreground">
                  {group.name}
                </span>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span>
                    {group.members.length} member{group.members.length === 1 ? "" : "s"}
                  </span>
                  <span>
                    {group.grants.length} grant{group.grants.length === 1 ? "" : "s"}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 flex-shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setManagingGroupId(group.id)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <Users className="size-3.5 mr-1" />
                  Manage
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => {
                    setEditingGroup(group);
                    setNameDialogOpen(true);
                  }}
                  className="text-muted-foreground hover:text-foreground"
                  title="Rename group"
                >
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setDeletingGroup(group)}
                  className="text-muted-foreground hover:text-danger hover:bg-danger-soft"
                  title="Delete group"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <GroupNameDialog
        open={nameDialogOpen}
        onOpenChange={setNameDialogOpen}
        orgId={orgId}
        group={editingGroup}
        onSaved={loadData}
      />

      <GroupDetailDialog
        open={!!managingGroupId}
        onOpenChange={(open) => {
          if (!open) setManagingGroupId(null);
        }}
        orgId={orgId}
        group={managingGroup}
        projects={projects}
        onChanged={loadData}
      />

      <ConfirmDialog
        open={!!deletingGroup}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeletingGroup(null);
        }}
        title={`Delete "${deletingGroup?.name}"?`}
        description="Members lose any permissions this group granted them. This action cannot be undone."
        confirmLabel={deleting ? "Deleting..." : "Delete"}
        onConfirm={handleDelete}
      />
    </div>
  );
}
