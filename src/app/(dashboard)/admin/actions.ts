"use server";

import { requireAdmin } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { UserRole, OrgRole, Plan, ProjectMemberRole } from "@prisma/client";
import { deleteObject, deleteObjectsWithPrefix } from "@/lib/s3";
import { sendOrgInviteEmail, getInviteExpiryDate } from "@/lib/invites";
import { logAdminAction } from "@/lib/audit-log";
import { revokeOAuthTokensForUser, revokeApiKeysForUser } from "@/lib/credential-revocation";
import { deletePasswordResetTokensForUser } from "@/lib/password-reset";
import { securityEvent } from "@/lib/security-events";
import { logError } from "@/lib/security-events";
import { runDrill, type DrillResult } from "@/lib/alerting";
import { createStorageMarker, STORAGE_MARKER_PROBLEM_TEXT } from "@/lib/storage-marker";
import { consumeRateLimit, LIMITS, tooManyAttemptsMessage } from "@/lib/rate-limit";

// Discriminated union returned by all admin mutation actions.
// Expected validation failures return { success: false, error } instead of throwing,
// so Next.js production mode cannot redact the message.
type ActionResult = { success: true } | { success: false; error: string };
type InviteResult = { success: true; emailError?: string } | { success: false; error: string };

// Get all users with project count
export async function getAdminUsers(search?: string) {
  await requireAdmin();
  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" as const } },
          { email: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : {};

  return prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
      role: true,
      createdAt: true,
      _count: { select: { projectMembers: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

// Full read-only profile for the admin user-detail page (JFR-171). Explicit select: never
// passwordHash, sessionVersion, or API key hashes/prefixes. Returns null for an unknown id.
export async function getAdminUserDetail(userId: string) {
  await requireAdmin();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
      role: true,
      createdAt: true,
      orgMembers: {
        select: { role: true, createdAt: true, org: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
      },
      projectMembers: {
        select: {
          role: true,
          project: { select: { id: true, key: true, name: true, isClosed: true, org: { select: { id: true, name: true } } } },
        },
        orderBy: { project: { name: "asc" } },
      },
      groupMemberships: {
        select: { group: { select: { id: true, name: true, org: { select: { id: true, name: true } } } } },
      },
      apiKeys: {
        select: { id: true, name: true, lastUsedAt: true, revokedAt: true, createdAt: true, org: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
      },
      _count: { select: { assignedIssues: true, reportedIssues: true, comments: true } },
    },
  });
  if (!user) return null;

  const lastActivity = await prisma.activityLog.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  return { ...user, lastActivityAt: lastActivity?.createdAt ?? null };
}

// Create a new user
export async function adminCreateUser(data: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();

  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) return { success: false, error: "Email already in use" };

  const passwordHash = await bcrypt.hash(data.password, 12);
  const user = await prisma.user.create({
    data: { name: data.name, email: data.email, passwordHash, role: data.role },
    select: { id: true, name: true, email: true, role: true },
  });

  if (user.role === "ADMIN") {
    securityEvent("admin.role_granted", {
      userId: actorId,
      targetUserId: user.id,
      meta: { to: "ADMIN", trigger: "admin_create_user" },
    });
  }

  await logAdminAction({
    actorId,
    action: "USER_CREATED",
    targetType: "User",
    targetId: user.id,
    targetLabel: user.email,
  });

  revalidatePath("/admin/users");
  return { success: true };
}

// Update user (name, email, role)
export async function adminUpdateUser(
  userId: string,
  updates: { name?: string; email?: string; role?: UserRole }
): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();

  if (updates.email) {
    const existing = await prisma.user.findFirst({
      where: { email: updates.email, NOT: { id: userId } },
    });
    if (existing) return { success: false, error: "Email already in use" };
  }

  const before = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, email: true, name: true },
  });

  const roleChanged = !!(updates.role && before && updates.role !== before.role);
  // The edit dialog always sends name, email and role, so compare against the stored
  // values: an unchanged role must not log "ADMIN → ADMIN" (JFR-202).
  const detailsChanged = !!(
    before &&
    ((updates.name !== undefined && updates.name !== before.name) ||
      (updates.email !== undefined && updates.email !== before.email))
  );
  const data = roleChanged ? { ...updates, sessionVersion: { increment: 1 } } : updates;

  const user = await prisma.user.update({
    where: { id: userId },
    data,
    select: { id: true, name: true, email: true, role: true },
  });

  if (roleChanged) {
    securityEvent("session.invalidated", {
      userId: actorId,
      targetUserId: userId,
      meta: { trigger: "admin_role_change" },
    });
    if (updates.role === "ADMIN") {
      securityEvent("admin.role_granted", {
        userId: actorId,
        targetUserId: userId,
        meta: { from: before?.role, to: "ADMIN", trigger: "admin_update_user" },
      });
    }
    // OAuth tokens have no captured session version to check live (SECH-94) —
    // revoke them here, the same trigger that invalidates web sessions.
    await revokeOAuthTokensForUser(userId);
  }

  if (roleChanged && before) {
    await logAdminAction({
      actorId,
      action: "ROLE_CHANGED",
      targetType: "User",
      targetId: user.id,
      targetLabel: user.email,
      metadata: { from: before.role, to: updates.role },
    });
  }
  if (detailsChanged) {
    await logAdminAction({
      actorId,
      action: "USER_UPDATED",
      targetType: "User",
      targetId: user.id,
      targetLabel: user.email,
    });
  }

  revalidatePath("/admin/users");
  return { success: true };
}

// Reset any user's password (admin override — no current password required)
export async function adminResetUserPassword(
  userId: string,
  newPassword: string
): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();

  if (newPassword.length < 8)
    return { success: false, error: "Password must be at least 8 characters" };

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash, sessionVersion: { increment: 1 } },
  });

  securityEvent("session.invalidated", {
    userId: actorId,
    targetUserId: userId,
    meta: { trigger: "admin_password_reset" },
  });
  // OAuth tokens have no captured session version to check live (SECH-94) —
  // revoke them here, the same trigger that invalidates web sessions.
  await revokeOAuthTokensForUser(userId);
  // An emailed reset link issued before this must not be able to overwrite the new password (JFR-183).
  await deletePasswordResetTokensForUser(userId);

  await logAdminAction({
    actorId,
    action: "PASSWORD_RESET",
    targetType: "User",
    targetId: userId,
    targetLabel: target?.email ?? userId,
  });

  revalidatePath("/admin/users");
  return { success: true };
}

// Add any user to any project (admin override)
// Ensures the user is also an OrgMember of the project's org to maintain invariants.
export async function adminAddUserToProject(
  userId: string,
  projectId: string,
  role: ProjectMemberRole
): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { orgId: true },
  });
  if (!project) return { success: false, error: "Project not found" };

  const existing = await prisma.projectMember.findUnique({
    where: { userId_projectId: { userId, projectId } },
  });
  if (existing) return { success: false, error: "User is already a member of this project" };

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });

  await prisma.orgMember.upsert({
    where: { orgId_userId: { orgId: project.orgId, userId } },
    create: { orgId: project.orgId, userId, role: "MEMBER" },
    update: {},
  });

  await prisma.projectMember.create({ data: { userId, projectId, role } });

  await logAdminAction({
    actorId,
    action: "USER_ADDED_TO_PROJECT",
    targetType: "User",
    targetId: userId,
    targetLabel: target?.email ?? userId,
    metadata: { projectId, role },
  });

  revalidatePath("/admin/users");
  revalidatePath("/admin/projects");
  return { success: true };
}

// Lightweight project list for admin dropdowns
export async function adminGetProjectsForSelect() {
  await requireAdmin();
  return prisma.project.findMany({
    select: { id: true, name: true, key: true },
    orderBy: { name: "asc" },
  });
}

// Delete user
export async function adminDeleteUser(userId: string): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();

  if (userId === actorId)
    return { success: false, error: "Cannot delete your own account" };

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });

  // Pre-flight: check ON DELETE RESTRICT relations before attempting the delete
  const [orgs, reportedIssues, attachments, docPages, pageRevisions, issueDocLinks, issueLinks, orgInvites, apiKeys] =
    await Promise.all([
      prisma.organization.count({ where: { ownerId: userId } }),
      prisma.issue.count({ where: { reporterId: userId } }),
      prisma.attachment.count({ where: { uploaderId: userId } }),
      prisma.docPage.count({ where: { authorId: userId } }),
      prisma.pageRevision.count({ where: { authorId: userId } }),
      prisma.issueDocLink.count({ where: { createdById: userId } }),
      prisma.issueLink.count({ where: { createdById: userId } }),
      prisma.orgInvite.count({ where: { invitedById: userId } }),
      // ApiKey.createdById is ON DELETE RESTRICT — without this the delete below dies on the FK.
      prisma.apiKey.count({ where: { createdById: userId } }),
    ]);

  const blockers: string[] = [];
  if (orgs > 0) blockers.push(`own ${orgs} ${orgs === 1 ? "organization" : "organizations"}`);
  if (reportedIssues > 0) blockers.push(`are the reporter on ${reportedIssues} ${reportedIssues === 1 ? "issue" : "issues"}`);
  if (attachments > 0) blockers.push(`have uploaded ${attachments} ${attachments === 1 ? "attachment" : "attachments"}`);
  if (docPages > 0) blockers.push(`have authored ${docPages} doc ${docPages === 1 ? "page" : "pages"}`);
  if (pageRevisions > 0) blockers.push(`have authored ${pageRevisions} doc page ${pageRevisions === 1 ? "revision" : "revisions"}`);
  if (issueDocLinks > 0) blockers.push(`have created ${issueDocLinks} issue-doc ${issueDocLinks === 1 ? "link" : "links"}`);
  if (issueLinks > 0) blockers.push(`have created ${issueLinks} issue ${issueLinks === 1 ? "link" : "links"}`);
  if (orgInvites > 0) blockers.push(`have sent ${orgInvites} pending org ${orgInvites === 1 ? "invite" : "invites"}`);
  if (apiKeys > 0) blockers.push(`have created ${apiKeys} org API ${apiKeys === 1 ? "key" : "keys"}`);

  if (blockers.length > 0) {
    const list =
      blockers.length === 1
        ? blockers[0]
        : blockers.slice(0, -1).join(", ") + ", and " + blockers[blockers.length - 1];
    return {
      success: false,
      error: `Can't delete this user — they ${list}. Reassign or resolve these first.`,
    };
  }

  await prisma.user.delete({ where: { id: userId } });

  await logAdminAction({
    actorId,
    action: "USER_DELETED",
    targetType: "User",
    targetId: userId,
    targetLabel: target?.email ?? userId,
  });

  revalidatePath("/admin/users");
  return { success: true };
}

// Get all projects with counts
export async function getAdminProjects(search?: string) {
  await requireAdmin();
  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" as const } },
          { key: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : {};

  return prisma.project.findMany({
    where,
    select: {
      id: true,
      name: true,
      key: true,
      isClosed: true,
      createdAt: true,
      org: { select: { id: true, name: true } },
      _count: { select: { members: true, issues: true } },
      members: {
        where: { role: "PROJECT_LEAD" },
        select: { user: { select: { name: true } } },
        take: 1,
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getAdminProjectDetail(projectId: string) {
  await requireAdmin();
  return prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      key: true,
      isClosed: true,
      createdAt: true,
      org: { select: { id: true, name: true, slug: true } },
      members: {
        select: {
          role: true,
          user: { select: { id: true, name: true, email: true, avatarUrl: true } },
        },
        orderBy: { role: "asc" },
      },
    },
  });
}

// ─── Org actions ────────────────────────────────────────────────────────────

export async function getAdminOrgs(search?: string) {
  await requireAdmin();
  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" as const } },
          { slug: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : {};

  return prisma.organization.findMany({
    where,
    select: {
      id: true,
      name: true,
      slug: true,
      plan: true,
      createdAt: true,
      owner: { select: { id: true, name: true, email: true } },
      _count: { select: { members: true, projects: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getAdminOrgMembers(orgId: string) {
  await requireAdmin();
  return prisma.orgMember.findMany({
    where: { orgId },
    select: {
      role: true,
      user: { select: { id: true, name: true, email: true, avatarUrl: true } },
    },
    orderBy: { role: "asc" },
  });
}

export async function getAdminOrgDetail(orgId: string) {
  await requireAdmin();
  return prisma.organization.findUnique({
    where: { id: orgId },
    select: {
      id: true,
      name: true,
      slug: true,
      plan: true,
      createdAt: true,
      owner: { select: { id: true, name: true, email: true } },
      members: {
        select: {
          role: true,
          user: { select: { id: true, name: true, email: true, avatarUrl: true } },
        },
        orderBy: { role: "asc" },
      },
      projects: {
        select: {
          id: true,
          name: true,
          key: true,
          isClosed: true,
          createdAt: true,
          _count: { select: { members: true, issues: true } },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });
}

export async function adminCreateOrg(data: {
  name: string;
  slug: string;
  plan: Plan;
  ownerId: string;
}): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();

  const existing = await prisma.organization.findUnique({ where: { slug: data.slug } });
  if (existing) return { success: false, error: "Slug already in use" };

  const org = await prisma.organization.create({
    data: {
      name: data.name,
      slug: data.slug,
      plan: data.plan,
      ownerId: data.ownerId,
      members: { create: { userId: data.ownerId, role: "OWNER" } },
    },
    select: { id: true, name: true, slug: true },
  });

  await logAdminAction({
    actorId,
    action: "ORG_CREATED",
    targetType: "Organization",
    targetId: org.id,
    targetLabel: org.name,
  });

  revalidatePath("/admin/orgs");
  return { success: true };
}

export async function adminAddOrgMember(
  orgId: string,
  userId: string,
  role: OrgRole
): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();

  const existing = await prisma.orgMember.findUnique({
    where: { orgId_userId: { orgId, userId } },
  });
  if (existing) return { success: false, error: "User is already a member of this org" };

  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } });

  await prisma.orgMember.create({ data: { orgId, userId, role } });

  await logAdminAction({
    actorId,
    action: "ORG_MEMBER_ADDED",
    targetType: "Organization",
    targetId: orgId,
    targetLabel: org?.name ?? orgId,
    metadata: { addedUserId: userId, role },
  });

  revalidatePath("/admin/orgs");
  return { success: true };
}

export async function adminRemoveOrgMember(orgId: string, userId: string): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();

  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { ownerId: true, name: true } });
  if (org?.ownerId === userId) return { success: false, error: "Cannot remove the org owner" };

  const projectCount = await prisma.projectMember.count({
    where: { userId, project: { orgId } },
  });
  if (projectCount > 0) {
    return {
      success: false,
      error: `Cannot remove this member — they still belong to ${projectCount} project(s) in this organization. Remove them from those projects first.`,
    };
  }

  await prisma.orgMember.delete({ where: { orgId_userId: { orgId, userId } } });
  // The removed user's OAuth tokens and org API keys for this org would otherwise
  // keep working — nothing else re-checks OrgMember on the request path (SECH-94).
  await revokeOAuthTokensForUser(userId, orgId);
  await revokeApiKeysForUser(userId, orgId);

  await logAdminAction({
    actorId,
    action: "ORG_MEMBER_REMOVED",
    targetType: "Organization",
    targetId: orgId,
    targetLabel: org?.name ?? orgId,
    metadata: { removedUserId: userId },
  });

  revalidatePath("/admin/orgs");
  return { success: true };
}

export async function adminDeleteOrg(orgId: string): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();

  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: { name: true, _count: { select: { projects: true } } },
  });
  if (!org) return { success: false, error: "Organization not found" };

  if (org._count.projects > 0) {
    return {
      success: false,
      error: `Cannot delete "${org.name}" — it still has ${org._count.projects} project(s). Delete or reassign all projects first.`,
    };
  }

  await prisma.organization.delete({ where: { id: orgId } });

  await logAdminAction({
    actorId,
    action: "ORG_DELETED",
    targetType: "Organization",
    targetId: orgId,
    targetLabel: org.name,
  });

  revalidatePath("/admin/orgs");
  return { success: true };
}

// ─── Project actions ─────────────────────────────────────────────────────────

// Delete project (admin override - no ownership check needed)
export async function adminDeleteProject(projectId: string): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { key: true },
  });
  if (!project) return { success: false, error: "Project not found" };

  const attachments = await prisma.attachment.findMany({
    where: { issue: { projectId } },
    select: { fileKey: true },
  });

  const docPages = await prisma.docPage.findMany({
    where: {
      docSpace: { projectId },
      fileKey: { not: null },
    },
    select: { id: true, docSpaceId: true, fileKey: true },
  });

  const keysToDelete = [
    ...attachments.map((a) => a.fileKey),
    ...docPages.map((p) => p.fileKey as string),
  ];

  for (const key of keysToDelete) {
    try {
      await deleteObject(key);
    } catch (e) {
      logError(`Failed to delete S3 object ${key}`, e);
    }
  }

  for (const page of docPages) {
    try {
      await deleteObjectsWithPrefix(`docs/${page.docSpaceId}/${page.id}/docx-images/`);
    } catch (e) {
      logError(`Failed to delete docx-images for page ${page.id}`, e);
    }
  }

  await prisma.project.delete({ where: { id: projectId } });

  await logAdminAction({
    actorId,
    action: "PROJECT_DELETED",
    targetType: "Project",
    targetId: projectId,
    targetLabel: project.key,
  });

  revalidatePath("/admin/projects");
  return { success: true };
}

// ─── Close / Reopen project ──────────────────────────────────────────────────

export async function closeProject(projectId: string) {
  const { userId: actorId } = await requireAdmin();
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { key: true } });
  await prisma.project.update({ where: { id: projectId }, data: { isClosed: true } });
  await logAdminAction({
    actorId,
    action: "PROJECT_CLOSED",
    targetType: "Project",
    targetId: projectId,
    targetLabel: project?.key ?? projectId,
  });
  revalidatePath('/admin/projects');
}

export async function reopenProject(projectId: string) {
  const { userId: actorId } = await requireAdmin();
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { key: true } });
  await prisma.project.update({ where: { id: projectId }, data: { isClosed: false } });
  await logAdminAction({
    actorId,
    action: "PROJECT_REOPENED",
    targetType: "Project",
    targetId: projectId,
    targetLabel: project?.key ?? projectId,
  });
  revalidatePath('/admin/projects');
}

// ─── Invite actions ───────────────────────────────────────────────────────────

export async function getAdminInvites(search?: string, orgId?: string) {
  await requireAdmin();

  const now = new Date();
  const invites = await prisma.orgInvite.findMany({
    where: {
      ...(orgId ? { orgId } : {}),
      ...(search
        ? {
            OR: [
              { email: { contains: search, mode: "insensitive" as const } },
              { org: { name: { contains: search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      email: true,
      role: true,
      accepted: true,
      acceptedAt: true,
      expiresAt: true,
      createdAt: true,
      org: { select: { id: true, name: true, slug: true } },
      invitedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return invites.map((invite) => ({
    ...invite,
    status: invite.accepted
      ? ("ACCEPTED" as const)
      : invite.expiresAt < now
        ? ("EXPIRED" as const)
        : ("PENDING" as const),
  }));
}

export async function adminGetOrgsForSelect() {
  await requireAdmin();
  return prisma.organization.findMany({
    select: { id: true, name: true, slug: true },
    orderBy: { name: "asc" },
  });
}

export async function adminCreateInvite(
  orgId: string,
  email: string,
  role: OrgRole
): Promise<InviteResult> {
  const { userId } = await requireAdmin();

  if (role === "OWNER") return { success: false, error: "Cannot invite with OWNER role" };

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { success: false, error: "Invalid email address" };
  }

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    const isMember = await prisma.orgMember.findUnique({
      where: { orgId_userId: { orgId, userId: existingUser.id } },
    });
    if (isMember)
      return { success: false, error: "This person is already a member of this organization." };
  }

  const expiresAt = getInviteExpiryDate();

  const invite = await prisma.orgInvite.upsert({
    where: { orgId_email: { orgId, email } },
    update: {
      token: crypto.randomUUID(),
      expiresAt,
      invitedById: userId,
      accepted: false,
      acceptedAt: null,
    },
    create: {
      orgId,
      email,
      role,
      expiresAt,
      invitedById: userId,
    },
    select: { token: true, expiresAt: true },
  });

  const [org, admin] = await Promise.all([
    prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
  ]);

  const emailResult = await sendOrgInviteEmail({
    to: email,
    orgName: org!.name,
    inviterName: admin!.name,
    token: invite.token,
    expiresAt: invite.expiresAt,
  });

  await logAdminAction({
    actorId: userId,
    action: "INVITE_CREATED",
    targetType: "OrgInvite",
    targetLabel: email,
  });

  revalidatePath("/admin/invites");

  if (!emailResult.success) {
    return { success: true, emailError: emailResult.error };
  }
  return { success: true };
}

export async function adminResendInvite(inviteId: string): Promise<InviteResult> {
  const { userId } = await requireAdmin();

  const existing = await prisma.orgInvite.findUnique({
    where: { id: inviteId },
    select: { accepted: true, email: true, orgId: true },
  });
  if (!existing) return { success: false, error: "Invite not found" };
  if (existing.accepted) return { success: false, error: "Cannot resend an accepted invite" };

  const expiresAt = getInviteExpiryDate();
  const invite = await prisma.orgInvite.update({
    where: { id: inviteId },
    data: { token: crypto.randomUUID(), expiresAt, invitedById: userId },
    select: { token: true, expiresAt: true, email: true, orgId: true },
  });

  const [org, admin] = await Promise.all([
    prisma.organization.findUnique({ where: { id: invite.orgId }, select: { name: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
  ]);

  const emailResult = await sendOrgInviteEmail({
    to: invite.email,
    orgName: org!.name,
    inviterName: admin!.name,
    token: invite.token,
    expiresAt: invite.expiresAt,
  });

  await logAdminAction({
    actorId: userId,
    action: "INVITE_RESENT",
    targetType: "OrgInvite",
    targetId: inviteId,
    targetLabel: invite.email,
  });

  revalidatePath("/admin/invites");

  if (!emailResult.success) {
    return { success: true, emailError: emailResult.error };
  }
  return { success: true };
}

export async function adminRevokeInvite(inviteId: string): Promise<ActionResult> {
  const { userId: actorId } = await requireAdmin();

  const existing = await prisma.orgInvite.findUnique({
    where: { id: inviteId },
    select: { accepted: true, email: true },
  });
  if (!existing) return { success: false, error: "Invite not found" };
  if (existing.accepted) {
    return {
      success: false,
      error: "Cannot revoke an accepted invite — the member is already part of the org",
    };
  }

  await prisma.orgInvite.delete({ where: { id: inviteId } });

  await logAdminAction({
    actorId,
    action: "INVITE_REVOKED",
    targetType: "OrgInvite",
    targetId: inviteId,
    targetLabel: existing.email,
  });

  revalidatePath("/admin/invites");
  return { success: true };
}

// ─── Audit log ────────────────────────────────────────────────────────────────

export async function getAdminAuditLog(search?: string) {
  await requireAdmin();
  const where = search
    ? {
        OR: [
          { actorName: { contains: search, mode: "insensitive" as const } },
          { actorEmail: { contains: search, mode: "insensitive" as const } },
          { targetLabel: { contains: search, mode: "insensitive" as const } },
          { action: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : {};

  return prisma.adminAuditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
  });
}

// ─── Owner alerting drill (SECH-117) ─────────────────────────────────────────

// Sends one synthetic alert per rule through the real delivery path. Admin-only.
export async function adminSendAlertDrill(): Promise<
  { success: true; result: DrillResult } | { success: false; error: string }
> {
  const { userId } = await requireAdmin();
  const limit = await consumeRateLimit(`alert-drill:${userId}`, LIMITS.alertDrillPerUser);
  if (!limit.allowed) return { success: false, error: tooManyAttemptsMessage(limit.retryAfterSeconds) };
  return { success: true, result: await runDrill() };
}

// ─── Storage marker (SECH-92 follow-up) ──────────────────────────────────────

// Binds this database to its bucket so the orphaned-attachment cleanup can prove they belong
// together before it deletes. Creates both halves only when neither exists; every other state
// is refused with an explanation, because "fixing" it by recreating the marker would defeat it.
export async function adminCreateStorageMarker(): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  try {
    const result = await createStorageMarker();
    if (!result.created) {
      return {
        success: false,
        error:
          result.problem === "already_set_up"
            ? "The storage marker already exists and matches."
            : STORAGE_MARKER_PROBLEM_TEXT[result.problem],
      };
    }
  } catch (error) {
    logError("adminCreateStorageMarker", error);
    return { success: false, error: "Could not create the storage marker. Nothing was changed; try again." };
  }
  await logAdminAction({
    actorId: userId,
    action: "STORAGE_MARKER_CREATED",
    targetType: "Storage",
    targetLabel: "Attachment storage marker",
  });
  revalidatePath("/admin/storage");
  return { success: true };
}
