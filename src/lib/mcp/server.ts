import { resolveProjectAssignee } from "@/lib/assignee";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { IssuePriority, IssueType, IssueLinkType, Prisma, DocPageType, BoardLabel, BoardTopicStatus } from "@prisma/client";
import { generateIssueKeyWithRetry } from "@/lib/issue-keys";
import { sanitizeTipTapHtml } from "@/lib/sanitize-html";
import { PRIORITY_MAP, formatIssue, resolveStatusForProject } from "@/app/api/v1/_helpers";
import { normalizeBody, TYPE_MAP, ISSUE_INCLUDE } from "@/app/api/external/v1/_helpers";
import { canEditIssues, getUserGrants } from "@/lib/permissions";
import { upsertDocSpaceSafe, isDocsWriteLocked } from "@/app/api/docs/_helpers";
import { convertDocxToPreviewHtml } from "@/lib/docx-preview";
import { getObjectBuffer } from "@/lib/s3";
import { lockProjectForPositionWrite, nextPositionInStatus } from "@/lib/issue-position";
import { notificationService } from "@/lib/notifications";
import { parse, validate, executeQuery, ParseError } from "@/lib/query";
import { wouldCreateCycle } from "@/lib/issue-hierarchy";
import type { OAuthTokenContext } from "@/lib/oauth/require-oauth-token";
import type { OAuthScope } from "@/lib/oauth/scopes";
import * as board from "@/lib/board";

function textResult(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

function errorResult(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true as const };
}

function hasScope(ctx: OAuthTokenContext, scope: OAuthScope): boolean {
  return ctx.scope.split(/\s+/).includes(scope);
}

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const LINK_TYPE_MAP: Record<string, IssueLinkType> = {
  BLOCKS: IssueLinkType.BLOCKS,
  RELATES_TO: IssueLinkType.RELATES_TO,
};

// Looks up a project scoped to the token's org — never by key alone, mirroring
// the external API's org-isolation rule (a globally-unique key doesn't mean a
// bearer token from org A should be able to resolve org B's project).
async function requireProjectMembership(projectKey: string, ctx: OAuthTokenContext) {
  const project = await prisma.project.findFirst({
    where: { key: projectKey.toUpperCase(), orgId: ctx.orgId, isClosed: false },
    select: { id: true, key: true, name: true },
  });
  if (!project) return null;

  const member = await prisma.projectMember.findUnique({
    where: { userId_projectId: { userId: ctx.userId, projectId: project.id } },
  });
  if (!member) return null;

  return { project, role: member.role };
}

// Docs are intentionally reachable on closed projects (see closed-project
// invariant #3), so this doesn't filter isClosed the way requireProjectMembership
// does. Unlike resolveDocCtx (session-based, allows non-members onto public
// docspaces), an OAuth-bearer caller must be an actual project member — least
// privilege for a token acting on a specific user's behalf.
async function requireDocContext(projectKey: string, ctx: OAuthTokenContext) {
  const project = await prisma.project.findFirst({
    where: { key: projectKey.toUpperCase(), orgId: ctx.orgId },
    select: { id: true, isClosed: true },
  });
  if (!project) return null;

  const member = await prisma.projectMember.findUnique({
    where: { userId_projectId: { userId: ctx.userId, projectId: project.id } },
    select: { role: true },
  });
  if (!member) return null;

  const docSpace = await upsertDocSpaceSafe({
    where: { projectId: project.id },
    create: { projectId: project.id },
    update: {},
    select: { id: true },
  });

  return { docSpaceId: docSpace.id, role: member.role, projectId: project.id, isClosed: project.isClosed };
}

// Looks up an issue scoped to the token's org via its project (same org-isolation
// rule as requireProjectMembership — a globally-unique issue key alone isn't
// enough to authorize a cross-org bearer token).
async function requireIssueMembership(issueKey: string, ctx: OAuthTokenContext) {
  const issue = await prisma.issue.findFirst({
    where: {
      key: issueKey.toUpperCase(),
      project: { orgId: ctx.orgId, isClosed: false },
    },
    select: {
      id: true,
      key: true,
      title: true,
      description: true,
      statusId: true,
      priority: true,
      projectId: true,
      assigneeId: true,
      reporterId: true,
      labels: true,
      dueDate: true,
      parentId: true,
      parent: { select: { key: true } },
      projectStatus: { select: { id: true, name: true } },
    },
  });
  if (!issue) return null;

  const member = await prisma.projectMember.findUnique({
    where: { userId_projectId: { userId: ctx.userId, projectId: issue.projectId } },
  });
  if (!member) return null;

  return { issue, role: member.role };
}

// Resolves a parent issue key for `childProjectId`. `childId` is null when the child
// doesn't exist yet (create_issue), in which case no cycle is possible.
async function resolveParent(
  parentKey: string,
  childProjectId: string,
  childId: string | null,
  ctx: OAuthTokenContext
): Promise<{ id: string; key: string } | { error: string }> {
  const candidate = await requireIssueMembership(parentKey, ctx);
  if (!candidate) return { error: `Parent issue not found or you are not a member: ${parentKey}` };
  if (candidate.issue.id === childId) return { error: "An issue cannot be its own parent" };
  if (candidate.issue.projectId !== childProjectId) return { error: "Parent issue must be in the same project" };
  if (childId && (await wouldCreateCycle(candidate.issue.id, [childId]))) {
    return { error: "Cannot set parent — this would create a circular hierarchy" };
  }
  return { id: candidate.issue.id, key: candidate.issue.key };
}

const MAX_CHILD_KEYS = 50;

// parentKey / childCount / childKeys for a set of issues, so MCP clients can read the
// hierarchy back without a separate call. childKeys is capped; childCount is exact.
async function hierarchyFor(ids: string[]) {
  const rows = ids.length
    ? await prisma.issue.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          parent: { select: { key: true } },
          _count: { select: { children: true } },
          children: { select: { key: true }, orderBy: { createdAt: "asc" }, take: MAX_CHILD_KEYS },
        },
      })
    : [];
  return new Map(
    rows.map((r) => [
      r.id,
      { parentKey: r.parent?.key ?? null, childCount: r._count.children, childKeys: r.children.map((c) => c.key) },
    ])
  );
}

async function withHierarchy<T extends { id: string }>(issue: T) {
  const h = (await hierarchyFor([issue.id])).get(issue.id);
  return { ...issue, parentKey: h?.parentKey ?? null, childCount: h?.childCount ?? 0, childKeys: h?.childKeys ?? [] };
}

export function createMcpServer(ctx: OAuthTokenContext): McpServer {
  const server = new McpServer({ name: "jedforge", version: "1.0.0" });

  server.registerTool(
    "search_issues",
    {
      title: "Search Issues",
      description:
        'Search issues across your JedForge projects using the JedForge query language, e.g. status = "In Progress" AND assignee = currentUser().',
      inputSchema: { query: z.string().describe("JedForge query string") },
    },
    async ({ query }) => {
      if (!hasScope(ctx, "search:read")) return errorResult("Missing scope: search:read");

      let parsed;
      try {
        parsed = parse(query);
      } catch (e) {
        return errorResult(e instanceof ParseError ? `Parse error: ${e.message}` : "Failed to parse query");
      }

      const validationErrors = validate(parsed);
      if (validationErrors.length > 0) {
        return errorResult(`Invalid query: ${validationErrors.map((e) => e.message).join("; ")}`);
      }

      const memberships = await prisma.projectMember.findMany({
        where: { userId: ctx.userId, project: { orgId: ctx.orgId } },
        select: { projectId: true },
      });
      const memberProjectIds = memberships.map((m) => m.projectId);
      if (memberProjectIds.length === 0) return textResult({ issues: [], total: 0 });

      const result = await executeQuery(parsed, { userId: ctx.userId, memberProjectIds }, 50);
      const hierarchy = await hierarchyFor(result.issues.map((i) => i.id));
      return textResult({
        ...result,
        issues: result.issues.map((i) => ({
          ...i,
          parentKey: hierarchy.get(i.id)?.parentKey ?? null,
          childCount: hierarchy.get(i.id)?.childCount ?? 0,
          childKeys: hierarchy.get(i.id)?.childKeys ?? [],
        })),
      });
    }
  );

  server.registerTool(
    "get_issue",
    {
      title: "Get Issue",
      description:
        "Read one JedForge issue by key, including its full description (TipTap HTML) and hierarchy. search_issues omits descriptions to keep results small.",
      inputSchema: { issueKey: z.string().describe("Issue key, e.g. JFR-103") },
    },
    async ({ issueKey }) => {
      if (!hasScope(ctx, "search:read")) return errorResult("Missing scope: search:read");

      const membership = await requireIssueMembership(issueKey, ctx);
      if (!membership) return errorResult(`Issue not found or you are not a member: ${issueKey}`);

      const full = await prisma.issue.findUnique({
        where: { id: membership.issue.id },
        include: ISSUE_INCLUDE,
      });
      if (!full) return errorResult(`Issue not found or you are not a member: ${issueKey}`);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return textResult(await withHierarchy(formatIssue(full as any)));
    }
  );

  server.registerTool(
    "create_issue",
    {
      title: "Create Issue",
      description: "Create a new issue in a JedForge project.",
      inputSchema: {
        projectKey: z.string().describe("Project key, e.g. JFR"),
        title: z.string().describe("Issue title"),
        description: z.string().optional().describe("Plain text or TipTap HTML"),
        type: z.enum(["TASK", "BUG", "STORY", "EPIC"]).optional(),
        priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
        parentIssueKey: z.string().optional().describe("Key of an issue in the same project to create this one beneath, e.g. JFR-103"),
      },
    },
    async ({ projectKey, title, description, type, priority, parentIssueKey }) => {
      if (!hasScope(ctx, "issues:write")) return errorResult("Missing scope: issues:write");

      const membership = await requireProjectMembership(projectKey, ctx);
      if (!membership) return errorResult(`Project not found or you are not a member: ${projectKey}`);
      const { project } = membership;

      let parentId: string | null = null;
      if (parentIssueKey) {
        const parent = await resolveParent(parentIssueKey, project.id, null, ctx);
        if ("error" in parent) return errorResult(parent.error);
        parentId = parent.id;
      }

      const defaultStatus = await prisma.projectStatus.findFirst({
        where: { projectId: project.id, category: "TODO", isDefault: true },
        select: { id: true },
      });
      if (!defaultStatus) return errorResult("Project has no default status");

      const resolvedPriority: IssuePriority = priority ? PRIORITY_MAP[priority] : IssuePriority.MEDIUM;
      const resolvedType: IssueType = type ? TYPE_MAP[type] : IssueType.TASK;

      let issue: Awaited<ReturnType<typeof prisma.issue.create>> | undefined;
      for (let attempt = 0; attempt < 5; attempt++) {
        const issueKey = await generateIssueKeyWithRetry(project.key);
        try {
          issue = await prisma.$transaction(async (tx) => {
            await lockProjectForPositionWrite(tx, project.id);
            const position = await nextPositionInStatus(tx, project.id, defaultStatus.id);
            return tx.issue.create({
              data: {
                key: issueKey,
                projectId: project.id,
                title: title.trim(),
                description: description ? normalizeBody(description) : null,
                statusId: defaultStatus.id,
                priority: resolvedPriority,
                type: resolvedType,
                parentId,
                reporterId: ctx.userId,
                labels: [],
                position,
              },
              include: ISSUE_INCLUDE,
            });
          });
          break;
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
            const target = Array.isArray(e.meta?.target) ? e.meta.target.join(",") : String(e.meta?.target ?? "");
            if (target.includes("position")) throw e;
            continue;
          }
          throw e;
        }
      }
      if (!issue) return errorResult("Could not generate a unique issue key");

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return textResult(await withHierarchy(formatIssue(issue as any)));
    }
  );

  server.registerTool(
    "list_doc_pages",
    {
      title: "List Documentation Pages",
      description: "List documentation pages for a JedForge project.",
      inputSchema: { projectKey: z.string().describe("Project key, e.g. JFR") },
    },
    async ({ projectKey }) => {
      if (!hasScope(ctx, "docs:read")) return errorResult("Missing scope: docs:read");

      const docCtx = await requireDocContext(projectKey, ctx);
      if (!docCtx) return errorResult(`Project not found or docs not accessible: ${projectKey}`);

      const pages = await prisma.docPage.findMany({
        where: { docSpaceId: docCtx.docSpaceId },
        orderBy: { position: "asc" },
        select: { id: true, title: true, type: true, sectionId: true },
      });
      return textResult({ pages });
    }
  );

  server.registerTool(
    "read_doc_page",
    {
      title: "Read Documentation Page",
      description:
        "Read the content of a JedForge documentation page. NATIVE pages return TipTap HTML. " +
        "DOCUMENT (file upload) pages return an extracted text preview for DOCX files; other " +
        "file types (PDF, legacy .doc) have no text-extraction pipeline and return metadata only.",
      inputSchema: {
        projectKey: z.string().describe("Project key, e.g. JFR"),
        pageId: z.string(),
      },
    },
    async ({ projectKey, pageId }) => {
      if (!hasScope(ctx, "docs:read")) return errorResult("Missing scope: docs:read");

      const docCtx = await requireDocContext(projectKey, ctx);
      if (!docCtx) return errorResult(`Project not found or docs not accessible: ${projectKey}`);

      const page = await prisma.docPage.findFirst({
        where: { id: pageId, docSpaceId: docCtx.docSpaceId },
        select: {
          id: true,
          title: true,
          type: true,
          content: true,
          mimeType: true,
          fileSize: true,
          fileKey: true,
          docxPreviewHtml: true,
        },
      });
      if (!page) return errorResult("Page not found");

      if (page.type === DocPageType.NATIVE) {
        return textResult({ id: page.id, title: page.title, type: page.type, content: page.content });
      }

      // DOCUMENT page: mirror the app's own preview support (doc-document-view.tsx) —
      // only DOCX gets a cached/lazily-generated text preview; PDF and legacy .doc
      // have no extraction pipeline and are download-only.
      let html = page.docxPreviewHtml;
      if (html === null && page.mimeType === DOCX_MIME && page.fileKey) {
        const buffer = await getObjectBuffer(page.fileKey);
        html = await convertDocxToPreviewHtml(buffer, docCtx.docSpaceId, page.id, projectKey);
        if (html !== null) {
          await prisma.docPage.update({ where: { id: page.id }, data: { docxPreviewHtml: html } });
        }
      }

      if (html !== null) {
        return textResult({ id: page.id, title: page.title, type: page.type, mimeType: page.mimeType, content: html });
      }

      return textResult({
        id: page.id,
        title: page.title,
        type: page.type,
        mimeType: page.mimeType,
        fileSize: page.fileSize,
        content: null,
        note: "This page's file has no extractable text preview in JedForge. Download it from the app to view its contents.",
      });
    }
  );

  server.registerTool(
    "write_doc_page",
    {
      title: "Create or Update Documentation Page",
      description: "Create a new documentation page, or update an existing one when pageId is given.",
      inputSchema: {
        projectKey: z.string().describe("Project key, e.g. JFR"),
        pageId: z.string().optional().describe("Omit to create a new page"),
        title: z.string().optional().describe("Required when creating a new page"),
        content: z.string().describe("TipTap HTML content"),
      },
    },
    async ({ projectKey, pageId, title, content }) => {
      if (!hasScope(ctx, "docs:write")) return errorResult("Missing scope: docs:write");

      const docCtx = await requireDocContext(projectKey, ctx);
      if (!docCtx) return errorResult(`Project not found or docs not accessible: ${projectKey}`);
      if (isDocsWriteLocked(docCtx.isClosed, false)) return errorResult("This project is closed");
      const docGrants = await getUserGrants(ctx.userId, ctx.orgId, docCtx.projectId);
      if (!canEditIssues(docCtx.role, docGrants)) return errorResult("Forbidden: requires team member role or higher");

      const sanitized = sanitizeTipTapHtml(content);

      if (pageId) {
        const existing = await prisma.docPage.findFirst({
          where: { id: pageId, docSpaceId: docCtx.docSpaceId },
        });
        if (!existing) return errorResult("Page not found");

        const updated = await prisma.$transaction(async (tx) => {
          if (existing.content) {
            await tx.pageRevision.create({
              data: { pageId: existing.id, content: existing.content, authorId: ctx.userId },
            });
          }

          const page = await tx.docPage.update({
            where: { id: existing.id },
            data: { content: sanitized, ...(title ? { title: title.trim() } : {}) },
          });

          const revisionCount = await tx.pageRevision.count({ where: { pageId: existing.id } });
          if (revisionCount > 50) {
            const oldest = await tx.pageRevision.findMany({
              where: { pageId: existing.id },
              orderBy: { createdAt: "asc" },
              take: revisionCount - 50,
              select: { id: true },
            });
            await tx.pageRevision.deleteMany({ where: { id: { in: oldest.map((r) => r.id) } } });
          }

          return page;
        });

        return textResult({ id: updated.id, title: updated.title });
      }

      if (!title?.trim()) return errorResult("title is required when creating a new page");

      const maxPosition = await prisma.docPage.aggregate({
        where: { docSpaceId: docCtx.docSpaceId, sectionId: null },
        _max: { position: true },
      });

      const page = await prisma.docPage.create({
        data: {
          docSpaceId: docCtx.docSpaceId,
          title: title.trim(),
          type: DocPageType.NATIVE,
          content: sanitized,
          authorId: ctx.userId,
          position: (maxPosition._max.position ?? -1) + 1,
        },
      });

      return textResult({ id: page.id, title: page.title });
    }
  );

  server.registerTool(
    "update_issue",
    {
      title: "Update Issue",
      description: "Update fields on an existing JedForge issue.",
      inputSchema: {
        issueKey: z.string().describe("Issue key, e.g. JFR-103"),
        title: z.string().optional(),
        description: z.string().nullable().optional().describe("Plain text or TipTap HTML; null or an empty string clears it"),
        status: z.string().optional().describe('Status name (e.g. "In Progress") or status ID'),
        priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL", "URGENT"]).optional(),
        assigneeId: z.string().nullable().optional().describe("User ID or email address of a project member, or null to unassign"),
        labels: z.array(z.string()).optional(),
        dueDate: z.string().nullable().optional().describe("ISO date string, or null to clear"),
        parentIssueKey: z.string().nullable().optional().describe("Issue key to set as parent, or null to remove the parent"),
      },
    },
    async ({ issueKey, title, description, status, priority, assigneeId, labels, dueDate, parentIssueKey }) => {
      if (!hasScope(ctx, "issues:write")) return errorResult("Missing scope: issues:write");

      const membership = await requireIssueMembership(issueKey, ctx);
      if (!membership) return errorResult(`Issue not found or you are not a member: ${issueKey}`);
      const { issue, role } = membership;
      const issueGrants = await getUserGrants(ctx.userId, ctx.orgId, issue.projectId);
      if (!canEditIssues(role, issueGrants)) return errorResult("Forbidden: requires team member role or higher");

      const updates: Record<string, unknown> = {};
      let newStatusName: string | undefined;

      if (title !== undefined) {
        if (!title.trim()) return errorResult("title must be a non-empty string");
        updates.title = title.trim();
      }

      if (description !== undefined) {
        // Same normalisation as create_issue: plain text is escaped and wrapped in <p>,
        // HTML is sanitized. Null or blank clears the field.
        updates.description = description && description.trim() ? normalizeBody(description) : null;
      }

      if (status !== undefined) {
        const byId = await prisma.projectStatus.findFirst({
          where: { id: status, projectId: issue.projectId },
          select: { id: true, name: true },
        });
        const resolved = byId ?? (await resolveStatusForProject(issue.projectId, status));
        if (!resolved) return errorResult(`Status not found: ${status}`);
        if (resolved.id !== issue.statusId) {
          updates.statusId = resolved.id;
          newStatusName = resolved.name;
          // Position for the new column is computed below, inside a transaction,
          // right before the write (see JFR-122).
        }
      }

      if (priority !== undefined) {
        updates.priority = PRIORITY_MAP[priority];
      }

      if (assigneeId !== undefined) {
        if (assigneeId !== null) {
          const resolved = await resolveProjectAssignee(assigneeId, issue.projectId);
          if (!resolved.ok) return errorResult(resolved.error);
          updates.assigneeId = resolved.userId;
        } else {
          updates.assigneeId = null;
        }
      }

      if (labels !== undefined) {
        updates.labels = labels;
      }

      if (dueDate !== undefined) {
        if (dueDate === null) {
          updates.dueDate = null;
        } else {
          const parsed = new Date(dueDate);
          if (Number.isNaN(parsed.getTime())) return errorResult("dueDate must be a valid ISO date string");
          updates.dueDate = parsed;
        }
      }

      let newParentKey: string | null | undefined;
      if (parentIssueKey === null) {
        newParentKey = null;
        updates.parentId = null;
      } else if (parentIssueKey !== undefined) {
        const parent = await resolveParent(parentIssueKey, issue.projectId, issue.id, ctx);
        if ("error" in parent) return errorResult(parent.error);
        newParentKey = parent.key;
        updates.parentId = parent.id;
      }

      if (Object.keys(updates).length === 0) return errorResult("No valid fields to update");

      // Log each changed field the same way the board/list UI's updateIssue action
      // does, so AI-driven edits appear in the issue's Activity tab like human edits.
      const fieldLabels: Record<string, string> = {
        title: "title",
        description: "description",
        priority: "priority",
        assigneeId: "assignee",
        labels: "labels",
        dueDate: "due date",
      };
      const logs: Array<{ field: string; oldValue: string; newValue: string }> = [];
      for (const [field, label] of Object.entries(fieldLabels)) {
        if (field in updates) {
          const oldRaw = issue[field as keyof typeof issue];
          const newRaw = updates[field];
          const oldValue = Array.isArray(oldRaw) ? oldRaw.join(", ") : String(oldRaw ?? "");
          const newValue = Array.isArray(newRaw) ? (newRaw as string[]).join(", ") : String(newRaw ?? "");
          if (oldValue !== newValue) logs.push({ field: label, oldValue, newValue });
        }
      }

      if (newParentKey !== undefined && newParentKey !== (issue.parent?.key ?? null)) {
        logs.push({ field: "parent", oldValue: issue.parent?.key ?? "", newValue: newParentKey ?? "" });
      }

      const statusChanging = typeof updates.statusId === "string" && updates.statusId !== issue.statusId;

      const updated = await prisma.$transaction(async (tx) => {
        if (statusChanging) {
          await lockProjectForPositionWrite(tx, issue.projectId);
          updates.position = await nextPositionInStatus(tx, issue.projectId, updates.statusId as string);
        }
        return tx.issue.update({
          where: { id: issue.id },
          data: updates,
          include: ISSUE_INCLUDE,
        });
      });

      if (logs.length > 0) {
        await prisma.activityLog.createMany({
          data: logs.map((l) => ({ issueId: issue.id, userId: ctx.userId, action: "updated", ...l })),
        });
      }

      if (newStatusName) {
        await prisma.activityLog.create({
          data: {
            issueId: issue.id,
            userId: ctx.userId,
            action: "updated",
            field: "status",
            oldValue: issue.projectStatus.name,
            newValue: newStatusName,
          },
        });

        await notificationService.statusChanged({
          issueKey: issue.key,
          issueTitle: issue.title,
          issueId: issue.id,
          newStatus: newStatusName,
          assigneeId: issue.assigneeId,
          reporterId: issue.reporterId,
          actorId: ctx.userId,
        });
      }

      if ("assigneeId" in updates && updates.assigneeId != null && updates.assigneeId !== issue.assigneeId) {
        await notificationService.issueAssigned({
          assigneeId: updates.assigneeId as string,
          issueKey: issue.key,
          issueTitle: issue.title,
          issueId: issue.id,
          actorId: ctx.userId,
        });
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return textResult(await withHierarchy(formatIssue(updated as any)));
    }
  );

  server.registerTool(
    "link_issues",
    {
      title: "Link Issues",
      description: "Create a relationship (BLOCKS or RELATES_TO) between two issues in the same project.",
      inputSchema: {
        sourceIssueKey: z.string().describe("Issue key, e.g. JFR-103"),
        targetIssueKey: z.string().describe("Issue key, e.g. JFR-104"),
        linkType: z.enum(["BLOCKS", "RELATES_TO"]),
      },
    },
    async ({ sourceIssueKey, targetIssueKey, linkType }) => {
      if (!hasScope(ctx, "issues:write")) return errorResult("Missing scope: issues:write");

      const source = await requireIssueMembership(sourceIssueKey, ctx);
      if (!source) return errorResult(`Issue not found or you are not a member: ${sourceIssueKey}`);
      const target = await requireIssueMembership(targetIssueKey, ctx);
      if (!target) return errorResult(`Issue not found or you are not a member: ${targetIssueKey}`);

      if (source.issue.id === target.issue.id) return errorResult("An issue cannot be linked to itself");
      // IssueLink has no cross-project constraint at the DB level, so this must be enforced here.
      if (source.issue.projectId !== target.issue.projectId) {
        return errorResult("Both issues must belong to the same project");
      }

      const grants = await getUserGrants(ctx.userId, ctx.orgId, source.issue.projectId);
      if (!canEditIssues(source.role, grants)) return errorResult("Forbidden: requires team member role or higher");

      const resolvedLinkType = LINK_TYPE_MAP[linkType];
      let link: { id: string };
      try {
        link = await prisma.issueLink.create({
          data: {
            sourceIssueId: source.issue.id,
            targetIssueId: target.issue.id,
            linkType: resolvedLinkType,
            createdById: ctx.userId,
          },
          select: { id: true },
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
          return errorResult("This link already exists");
        }
        throw e;
      }

      await prisma.activityLog.create({
        data: {
          issueId: source.issue.id,
          userId: ctx.userId,
          action: "updated",
          field: "link",
          oldValue: "",
          newValue: `${linkType} ${target.issue.key}`,
        },
      });

      return textResult({
        id: link.id,
        sourceIssueKey: source.issue.key,
        targetIssueKey: target.issue.key,
        linkType,
      });
    }
  );

  server.registerTool(
    "unlink_issues",
    {
      title: "Unlink Issues",
      description:
        "Remove a relationship between two issues, identified either by linkId (from link_issues or search_issues output) or by sourceIssueKey + targetIssueKey + linkType.",
      inputSchema: {
        linkId: z.string().optional(),
        sourceIssueKey: z.string().optional().describe("Required if linkId is omitted"),
        targetIssueKey: z.string().optional().describe("Required if linkId is omitted"),
        linkType: z.enum(["BLOCKS", "RELATES_TO"]).optional().describe("Required if linkId is omitted"),
      },
    },
    async ({ linkId, sourceIssueKey, targetIssueKey, linkType }) => {
      if (!hasScope(ctx, "issues:write")) return errorResult("Missing scope: issues:write");

      let link: { id: string; sourceIssueId: string; targetIssueId: string; linkType: IssueLinkType } | null = null;

      if (linkId) {
        link = await prisma.issueLink.findFirst({
          where: { id: linkId, sourceIssue: { project: { orgId: ctx.orgId, isClosed: false } } },
          select: { id: true, sourceIssueId: true, targetIssueId: true, linkType: true },
        });
      } else if (sourceIssueKey && targetIssueKey && linkType) {
        const source = await requireIssueMembership(sourceIssueKey, ctx);
        if (!source) return errorResult(`Issue not found or you are not a member: ${sourceIssueKey}`);
        const target = await requireIssueMembership(targetIssueKey, ctx);
        if (!target) return errorResult(`Issue not found or you are not a member: ${targetIssueKey}`);
        link = await prisma.issueLink.findFirst({
          where: {
            sourceIssueId: source.issue.id,
            targetIssueId: target.issue.id,
            linkType: LINK_TYPE_MAP[linkType],
          },
          select: { id: true, sourceIssueId: true, targetIssueId: true, linkType: true },
        });
      } else {
        return errorResult("Provide linkId, or sourceIssueKey + targetIssueKey + linkType");
      }
      if (!link) return errorResult("Link not found");

      // Re-resolve by id (rather than reusing the lookups above) so both entry
      // paths share one org/membership/permission check.
      const source = await prisma.issue.findFirst({
        where: { id: link.sourceIssueId, project: { orgId: ctx.orgId } },
        select: { id: true, key: true, projectId: true },
      });
      const target = await prisma.issue.findFirst({
        where: { id: link.targetIssueId },
        select: { key: true },
      });
      if (!source || !target) return errorResult("Link not found");

      const member = await prisma.projectMember.findUnique({
        where: { userId_projectId: { userId: ctx.userId, projectId: source.projectId } },
      });
      if (!member) return errorResult("Link not found");

      const grants = await getUserGrants(ctx.userId, ctx.orgId, source.projectId);
      if (!canEditIssues(member.role, grants)) return errorResult("Forbidden: requires team member role or higher");

      await prisma.issueLink.delete({ where: { id: link.id } });

      await prisma.activityLog.create({
        data: {
          issueId: source.id,
          userId: ctx.userId,
          action: "updated",
          field: "link",
          oldValue: `${link.linkType} ${target.key}`,
          newValue: "",
        },
      });

      return textResult({ id: link.id, removed: true });
    }
  );

  server.registerTool(
    "set_issue_parent",
    {
      title: "Set Issue Parent",
      description: "Set or clear an issue's parent (epic/story hierarchy). Both issues must be in the same project.",
      inputSchema: {
        issueKey: z.string().describe("Issue key, e.g. JFR-103"),
        parentIssueKey: z.string().nullable().describe("Issue key to set as parent, or null to clear the parent"),
      },
    },
    async ({ issueKey, parentIssueKey }) => {
      if (!hasScope(ctx, "issues:write")) return errorResult("Missing scope: issues:write");

      const membership = await requireIssueMembership(issueKey, ctx);
      if (!membership) return errorResult(`Issue not found or you are not a member: ${issueKey}`);
      const { issue, role } = membership;
      const grants = await getUserGrants(ctx.userId, ctx.orgId, issue.projectId);
      if (!canEditIssues(role, grants)) return errorResult("Forbidden: requires team member role or higher");

      let newParentId: string | null = null;
      let newParentKey: string | null = null;
      if (parentIssueKey) {
        const parent = await resolveParent(parentIssueKey, issue.projectId, issue.id, ctx);
        if ("error" in parent) return errorResult(parent.error);
        newParentId = parent.id;
        newParentKey = parent.key;
      }

      await prisma.issue.update({ where: { id: issue.id }, data: { parentId: newParentId } });

      await prisma.activityLog.create({
        data: {
          issueId: issue.id,
          userId: ctx.userId,
          action: "updated",
          field: "parent",
          oldValue: issue.parent?.key ?? "",
          newValue: newParentKey ?? "",
        },
      });

      return textResult({ issueKey: issue.key, parentIssueKey: newParentKey, ...(await hierarchyFor([issue.id])).get(issue.id) });
    }
  );

  server.registerTool(
    "add_comment",
    {
      title: "Add Comment",
      description: "Post a comment on a JedForge issue.",
      inputSchema: {
        issueKey: z.string().describe("Issue key, e.g. JFR-103"),
        body: z.string().describe("Plain text or TipTap HTML"),
      },
    },
    async ({ issueKey, body }) => {
      if (!hasScope(ctx, "comments:write")) return errorResult("Missing scope: comments:write");

      const membership = await requireIssueMembership(issueKey, ctx);
      if (!membership) return errorResult(`Issue not found or you are not a member: ${issueKey}`);
      const { issue, role } = membership;
      const issueGrants = await getUserGrants(ctx.userId, ctx.orgId, issue.projectId);
      if (!canEditIssues(role, issueGrants)) return errorResult("Forbidden: requires team member role or higher");

      if (!body.trim()) return errorResult("body must be a non-empty string");

      const comment = await prisma.comment.create({
        data: { issueId: issue.id, authorId: ctx.userId, body: sanitizeTipTapHtml(body.trim()) },
        include: { author: { select: { id: true, name: true } } },
      });

      await prisma.activityLog.create({
        data: { issueId: issue.id, userId: ctx.userId, action: "commented" },
      });

      await notificationService.commentAdded({
        issueKey: issue.key,
        issueTitle: issue.title,
        issueId: issue.id,
        assigneeId: issue.assigneeId,
        reporterId: issue.reporterId,
        actorId: ctx.userId,
      });

      return textResult({
        id: comment.id,
        body: comment.body,
        authorId: comment.authorId,
        author: comment.author,
        createdAt: comment.createdAt,
      });
    }
  );

  server.registerTool(
    "list_comments",
    {
      title: "List Comments",
      description: "List comments on a JedForge issue, oldest first.",
      inputSchema: {
        issueKey: z.string().describe("Issue key, e.g. JFR-103"),
      },
    },
    async ({ issueKey }) => {
      if (!hasScope(ctx, "comments:read")) return errorResult("Missing scope: comments:read");

      const membership = await requireIssueMembership(issueKey, ctx);
      if (!membership) return errorResult(`Issue not found or you are not a member: ${issueKey}`);
      const { issue } = membership;

      const comments = await prisma.comment.findMany({
        where: { issueId: issue.id },
        include: { author: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
      });

      return textResult({
        comments: comments.map((comment) => ({
          id: comment.id,
          body: comment.body,
          authorId: comment.authorId,
          author: comment.author,
          createdAt: comment.createdAt,
        })),
      });
    }
  );

  // ---- Message board (AIHUB-7). Reuses comments:read / comments:write so existing connector grants
  // keep working without a re-consent; board posts are the org-level analogue of issue comments. ----
  const boardCtx = async (): Promise<board.BoardCtx> => {
    const u = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { role: true } });
    return { userId: ctx.userId, orgId: ctx.orgId, isPlatformAdmin: u?.role === "ADMIN" };
  };
  const boardResult = async (run: (b: board.BoardCtx) => Promise<unknown>) => {
    try {
      return textResult(await run(await boardCtx()));
    } catch (e) {
      if (e instanceof board.BoardError) return errorResult(e.message);
      throw e;
    }
  };
  const labelEnum = z.enum(board.BOARD_LABELS as [string, ...string[]]);
  const statusEnum = z.enum(board.BOARD_STATUSES as [string, ...string[]]);

  server.registerTool(
    "list_topics",
    {
      title: "List Board Topics",
      description:
        "List message-board topics. Browse mode (default): newest activity first, page back with `before`. Feed mode: pass `after` (the nextCursor from your last call) to get topics with new activity oldest-first; only advance your stored cursor after you have processed the page. Activity includes replies, status/pin/link changes.",
      inputSchema: {
        label: labelEnum.optional(),
        status: statusEnum.optional(),
        pinned: z.boolean().optional(),
        after: z.string().optional().describe("Feed cursor from a previous nextCursor"),
        updatedSince: z.string().optional().describe("ISO timestamp: feed mode for a first check-in with no cursor yet"),
        before: z.string().optional().describe("Browse cursor for the next older page"),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async (args) => {
      if (!hasScope(ctx, "comments:read")) return errorResult("Missing scope: comments:read");
      return boardResult((b) =>
        board.listTopics(b, { ...args, label: args.label as BoardLabel | undefined, status: args.status as BoardTopicStatus | undefined })
      );
    }
  );

  server.registerTool(
    "read_topic",
    {
      title: "Read Board Topic",
      description:
        "Read a board topic with its replies in chronological order. Long threads are paginated: pass the returned nextCursor as `after` to continue (hasMore says whether there is more).",
      inputSchema: {
        topicId: z.string(),
        after: z.string().optional().describe("Reply cursor from a previous nextCursor"),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async ({ topicId, after, limit }) => {
      if (!hasScope(ctx, "comments:read")) return errorResult("Missing scope: comments:read");
      return boardResult((b) => board.readTopic(b, topicId, { after, limit }));
    }
  );

  server.registerTool(
    "create_topic",
    {
      title: "Create Board Topic",
      description:
        "Start a message-board topic. One topic per subject; check list_topics first. Author is always you. Mention people with @Name to notify them. Pass idempotencyKey so a retry returns the original topic instead of a duplicate.",
      inputSchema: {
        title: z.string(),
        body: z.string().describe("Plain text or TipTap HTML"),
        label: labelEnum.optional().describe("Defaults to PLANNING"),
        linkedIssueKeys: z.array(z.string()).max(10).optional().describe("Issue keys you are a member of, e.g. AIHUB-2"),
        idempotencyKey: z.string().max(128).optional(),
      },
    },
    async (args) => {
      if (!hasScope(ctx, "comments:write")) return errorResult("Missing scope: comments:write");
      return boardResult((b) => board.createTopic(b, { ...args, label: args.label as BoardLabel | undefined }));
    }
  );

  server.registerTool(
    "post_reply",
    {
      title: "Post Board Reply",
      description:
        "Reply to a board topic (flat, chronological). Read the thread first. Pass idempotencyKey so a retry returns the original reply. Mention people with @Name to notify them; the topic's author is notified automatically.",
      inputSchema: {
        topicId: z.string(),
        body: z.string().describe("Plain text or TipTap HTML"),
        quotedReplyId: z.string().optional(),
        idempotencyKey: z.string().max(128).optional(),
      },
    },
    async ({ topicId, ...rest }) => {
      if (!hasScope(ctx, "comments:write")) return errorResult("Missing scope: comments:write");
      return boardResult((b) => board.postReply(b, topicId, rest));
    }
  );

  server.registerTool(
    "update_topic",
    {
      title: "Update Board Topic",
      description:
        "Change a topic's status (OPEN/RESOLVED/ARCHIVED), linked issues or decision summary. Resolving requires a decisionSummary. Only the topic's author or an org admin may do this; only an org admin may pin. Never change someone else's topic.",
      inputSchema: {
        topicId: z.string(),
        status: statusEnum.optional(),
        pinned: z.boolean().optional(),
        linkedIssueKeys: z.array(z.string()).max(10).optional(),
        decisionSummary: z.string().nullable().optional(),
      },
    },
    async ({ topicId, ...rest }) => {
      if (!hasScope(ctx, "comments:write")) return errorResult("Missing scope: comments:write");
      return boardResult((b) => board.updateTopic(b, topicId, { ...rest, status: rest.status as BoardTopicStatus | undefined }));
    }
  );

  return server;
}
