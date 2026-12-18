"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Download, Upload, FileText, AlertCircle, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ReferencedIssuesPanel } from "@/components/docs/referenced-issues-panel";
import { DocTypeIcon } from "@/components/docs/doc-type-icon";
import { DocWorkbar } from "@/components/docs/doc-workbar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { actionErrorMessage } from "@/lib/action-error";

interface DocDocumentViewProps {
  page: {
    id: string;
    title: string;
    mimeType: string | null;
    fileSize: number | null;
    updatedAt: string;
    author: { id: string; name: string; avatarUrl: string | null };
  };
  projectKey: string;
  readOnly?: boolean;
  canDelete?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isPdf(mimeType: string | null): boolean {
  return mimeType === "application/pdf";
}

function isDocx(mimeType: string | null): boolean {
  return mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
}

export function DocDocumentView({ page, projectKey, readOnly = false, canDelete = false }: DocDocumentViewProps) {
  const router = useRouter();
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/docs/${projectKey}/pages/${page.id}/file`)
      .then((r) => r.json())
      .then((data: { url?: string; html?: string | null; error?: string }) => {
        if (cancelled) return;
        if (data.url) {
          setFileUrl(data.url);
          setPreviewHtml(data.html ?? null);
        } else {
          setError(data.error ?? "Failed to load file");
        }
      })
      .catch(() => {
        if (!cancelled) setError("Failed to load file");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [projectKey, page.id]);

  async function handleReplace(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setReplacing(true);
    setReplaceError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/docs/${projectKey}/pages/${page.id}/file`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        throw new Error(data.error ?? "Upload failed");
      }
      // Reload page to get fresh presigned URL
      window.location.reload();
    } catch (err) {
      setReplaceError(actionErrorMessage(err, "Upload failed"));
    } finally {
      setReplacing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDelete() {
    try {
      const res = await fetch(`/api/docs/${projectKey}/pages/${page.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      router.push(`/projects/${projectKey}/docs`);
      router.refresh();
    } catch {
      toast.error("Failed to delete document. Please try again.");
    }
  }

  return (
    <div className="flex flex-col min-h-0 flex-1">
      <DocWorkbar
        backHref={`/projects/${projectKey}/docs`}
        backLabel="Docs"
        title={page.title}
        actions={
          <>
            {replaceError && (
              <span className="text-xs text-danger">{replaceError}</span>
            )}
            {canDelete && (
              <button
                onClick={() => setDeleteOpen(true)}
                title="Delete document"
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border border-border-soft text-muted-foreground hover:bg-danger-soft hover:text-danger transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            )}
            {!readOnly && (
              <label className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md border border-border-soft text-muted-foreground hover:bg-surface-active transition-colors cursor-pointer ${replacing ? "opacity-50 pointer-events-none" : ""}`}>
                {replacing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{replacing ? "Uploading…" : "Replace"}</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  aria-label="Replace the document"
                  accept=".pdf,.docx,.doc,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  onChange={handleReplace}
                  disabled={replacing}
                />
              </label>
            )}
            {fileUrl && (
              <a
                href={fileUrl}
                download={page.title}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            )}
          </>
        }
      />

      {/* Title */}
      <div className="mb-4">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2">
          <DocTypeIcon type="DOCUMENT" mimeType={page.mimeType} size={24} />
          {page.title}
        </h1>
        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
          {page.mimeType === "application/pdf" ? "PDF" : "Word Document"}
          {page.fileSize !== null && <span>· {formatBytes(page.fileSize)}</span>}
          <span>· Updated {new Date(page.updatedAt).toLocaleDateString()} by {page.author.name}</span>
        </div>
      </div>

      {/* Referenced issues */}
      <ReferencedIssuesPanel projectKey={projectKey} pageId={page.id} />

      {/* Viewer area */}
      <div className="flex-1 min-h-0 bg-surface rounded-[10px] shadow-[var(--shadow-panel)] overflow-hidden">
        {loading && (
          <div className="flex items-center justify-center h-64 gap-2 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-sm">Loading document…</span>
          </div>
        )}
        {error && !loading && (
          <div className="flex items-center justify-center h-64 gap-2 text-muted-foreground">
            <AlertCircle className="w-5 h-5" />
            <span className="text-sm">{error}</span>
          </div>
        )}
        {fileUrl && !loading && (
          isPdf(page.mimeType) ? (
            <iframe
              src={fileUrl}
              className="w-full h-full min-h-[600px]"
              title={page.title}
            />
          ) : isDocx(page.mimeType) && previewHtml ? (
            <div
              className="rich-prose text-sm text-foreground max-w-none p-6 overflow-y-auto h-full"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 py-20 text-center px-6">
              <FileText className="w-16 h-16 text-muted-foreground/50" />
              <div>
                <p className="text-base font-semibold text-foreground">
                  {page.title}
                </p>
                <p className="text-sm text-muted-foreground mt-1">
                  Word documents can&apos;t be previewed in the browser. Use the Download button to open it.
                </p>
              </div>
              {fileUrl && (
                <a
                  href={fileUrl}
                  download={page.title}
                  className="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Download {page.mimeType === "application/pdf" ? "PDF" : "Document"}
                </a>
              )}
            </div>
          )
        )}
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this document?"
        description={`"${page.title}" will be permanently deleted.`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
      />
    </div>
  );
}
