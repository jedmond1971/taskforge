"use client";

import { useState, useTransition, useEffect } from "react";
import Link from "next/link";
import { FileText, File, Plus, X, Search, FolderOpen } from "lucide-react";
import { DocPageType } from "@prisma/client";
import { linkDocPage, unlinkDocPage } from "@/app/(dashboard)/projects/[projectKey]/actions";
import { EmptyState } from "@/components/ui/empty-state";
import { toast } from "sonner";

type LinkedPage = {
  id: string;
  title: string;
  type: DocPageType;
};

type DocLink = {
  id: string;
  pageId: string;
  page: LinkedPage;
};

type AllPage = {
  id: string;
  title: string;
  type: DocPageType;
};

interface RelatedDocsSectionProps {
  issueId: string;
  projectKey: string;
  initialLinks: DocLink[];
  canEdit: boolean;
}

function PageTypeIcon({ type }: { type: DocPageType }) {
  return type === "DOCUMENT" ? (
    <File className="w-3.5 h-3.5 text-muted-foreground/70 flex-shrink-0" />
  ) : (
    <FileText className="w-3.5 h-3.5 text-muted-foreground/70 flex-shrink-0" />
  );
}

function LinkPickerDialog({
  projectKey,
  linkedPageIds,
  onLink,
  onClose,
}: {
  projectKey: string;
  linkedPageIds: Set<string>;
  onLink: (page: AllPage) => void;
  onClose: () => void;
}) {
  const [pages, setPages] = useState<AllPage[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/docs/${projectKey}/pages`)
      .then((r) => r.json())
      .then((data: { pages?: AllPage[] }) => setPages(data.pages ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [projectKey]);

  const filtered = pages.filter(
    (p) =>
      !linkedPageIds.has(p.id) &&
      p.title.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-surface border border-border-soft rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-border-soft">
          <h3 className="text-sm font-semibold text-foreground">Link a doc page</h3>
          <button
            onClick={onClose}
            className="p-1 text-muted-foreground/70 hover:text-foreground rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3">
          <div className="flex items-center gap-2 px-3 py-2 bg-surface-raised border border-border-soft rounded-lg">
            <Search className="w-3.5 h-3.5 text-muted-foreground/70 flex-shrink-0" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pages…"
              className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
            />
          </div>
        </div>

        <div className="px-2 pb-3 max-h-64 overflow-y-auto">
          {loading ? (
            <p className="text-center text-sm text-muted-foreground/70 py-6">Loading…</p>
          ) : filtered.length === 0 ? (
            pages.length === 0 ? (
              <EmptyState
                icon={FolderOpen}
                title="No pages in this project yet"
                message="Create a doc page first, then link it here."
                className="py-6"
              />
            ) : (
              <EmptyState
                icon={Search}
                title="No matching pages"
                message="Try a different search term."
                className="py-6"
              />
            )
          ) : (
            filtered.map((page) => (
              <button
                key={page.id}
                onClick={() => onLink(page)}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg hover:bg-surface-active transition-colors text-left"
              >
                <PageTypeIcon type={page.type} />
                <span className="text-sm text-foreground truncate">{page.title}</span>
                <span className="ml-auto text-xs text-muted-foreground/70 shrink-0">
                  {page.type === "DOCUMENT" ? "Document" : "Page"}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function RelatedDocsSection({
  issueId,
  projectKey,
  initialLinks,
  canEdit,
}: RelatedDocsSectionProps) {
  const [links, setLinks] = useState<DocLink[]>(initialLinks);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Keep in sync when the server refreshes the parent, adjusted during render (not in an effect).
  const [syncedLinks, setSyncedLinks] = useState(initialLinks);
  if (syncedLinks !== initialLinks) {
    setSyncedLinks(initialLinks);
    setLinks(initialLinks);
  }

  function handleLink(page: AllPage) {
    setPickerOpen(false);
    const optimistic: DocLink = {
      id: `temp-${page.id}`,
      pageId: page.id,
      page,
    };
    setLinks((prev) => [...prev, optimistic]);
    startTransition(async () => {
      try {
        await linkDocPage(projectKey, issueId, page.id);
        toast.success("Doc page linked");
      } catch {
        setLinks((prev) => prev.filter((l) => l.pageId !== page.id));
        toast.error("Failed to link page");
      }
    });
  }

  function handleUnlink(pageId: string) {
    setLinks((prev) => prev.filter((l) => l.pageId !== pageId));
    startTransition(async () => {
      try {
        await unlinkDocPage(projectKey, issueId, pageId);
        toast.success("Link removed");
      } catch {
        toast.error("Failed to remove link");
      }
    });
  }

  const linkedPageIds = new Set(links.map((l) => l.pageId));

  return (
    <>
      {pickerOpen && (
        <LinkPickerDialog
          projectKey={projectKey}
          linkedPageIds={linkedPageIds}
          onLink={handleLink}
          onClose={() => setPickerOpen(false)}
        />
      )}

      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-medium text-muted-foreground">
            Related Docs
            {links.length > 0 && (
              <span className="ml-2 text-xs text-muted-foreground/70 bg-muted rounded px-1.5 py-0.5 font-mono">
                {links.length}
              </span>
            )}
          </h3>
          {canEdit && (
            <button
              onClick={() => setPickerOpen(true)}
              disabled={isPending}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary/80 transition-colors disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Link a doc page
            </button>
          )}
        </div>

        <div className="rounded-lg border border-border-soft overflow-hidden">
          {links.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No related docs"
              message={canEdit ? undefined : "No documentation has been linked to this issue yet."}
              action={canEdit ? { label: "Link a doc page", onClick: () => setPickerOpen(true) } : undefined}
              className="py-6"
            />
          ) : (
            <div className="divide-y divide-border-soft">
              {links.map((link) => (
                <div
                  key={link.id}
                  className="flex items-center gap-2.5 px-3 py-2 group"
                >
                  <PageTypeIcon type={link.page.type} />
                  <Link
                    href={`/projects/${projectKey}/docs/${link.page.id}`}
                    className="flex-1 text-sm text-foreground hover:text-primary/80 hover:underline truncate"
                  >
                    {link.page.title}
                  </Link>
                  <span className="text-xs text-muted-foreground/70 shrink-0">
                    {link.page.type === "DOCUMENT" ? "Document" : "Page"}
                  </span>
                  {canEdit && (
                    <button
                      onClick={() => handleUnlink(link.pageId)}
                      disabled={isPending}
                      className="p-0.5 text-muted-foreground/40 hover:text-red-500 dark:hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all disabled:opacity-50"
                      title="Remove link"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
