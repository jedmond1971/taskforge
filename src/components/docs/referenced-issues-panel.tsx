"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { StatusCategory } from "@prisma/client";
import { CATEGORY_COLOR } from "@/lib/issue-utils";
import { GitBranch } from "lucide-react";

type LinkedIssue = {
  id: string;
  key: string;
  title: string;
  projectStatus: { id: string; name: string; category: StatusCategory };
};

type LinkEntry = {
  id: string;
  issue: LinkedIssue;
};

interface ReferencedIssuesPanelProps {
  projectKey: string;
  pageId: string;
}

export function ReferencedIssuesPanel({ projectKey, pageId }: ReferencedIssuesPanelProps) {
  const [links, setLinks] = useState<LinkEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/docs/${projectKey}/pages/${pageId}/links`)
      .then((r) => r.json())
      .then((data: { links?: LinkEntry[] }) => {
        if (!cancelled) setLinks(data.links ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [projectKey, pageId]);

  if (loading || links.length === 0) return null;

  return (
    <div className="pt-4 border-t border-border-soft">
      <div className="flex items-center gap-1.5 mb-2">
        <GitBranch className="w-3.5 h-3.5 text-muted-foreground/70" />
        <h4 className="text-xs font-medium text-muted-foreground">
          Referenced by {links.length === 1 ? "1 issue" : `${links.length} issues`}
        </h4>
      </div>
      <div className="space-y-1">
        {links.map(({ id, issue }) => {
          const statusCfg = CATEGORY_COLOR[issue.projectStatus.category];
          return (
            <Link
              key={id}
              href={`/projects/${projectKey}/issues/${issue.key}`}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-surface-active transition-colors group"
            >
              <span
                className={`text-xs font-medium px-1.5 py-0.5 rounded whitespace-nowrap ${statusCfg.color} ${statusCfg.bg}`}
              >
                {issue.projectStatus.name}
              </span>
              <span className="font-mono text-xs text-primary shrink-0">
                {issue.key}
              </span>
              <span className="text-sm text-muted-foreground truncate group-hover:text-foreground">
                {issue.title}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
