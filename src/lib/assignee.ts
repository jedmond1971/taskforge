import { prisma } from "@/lib/prisma";

export const ASSIGNEE_NOT_MEMBER_ERROR = "Assignee is not a member of this project";

/**
 * Resolve an assignee identifier (internal user ID, or email address) to a user ID
 * and verify that user is a member of the project (AIHUB-6).
 *
 * An identifier containing "@" is treated as an email (case-insensitive match);
 * anything else is treated as a user ID. Unknown identifiers and non-members get the
 * same error, so this can't be used to probe which emails have accounts.
 */
export async function resolveProjectAssignee(
  identifier: string,
  projectId: string
): Promise<{ ok: true; userId: string } | { ok: false; error: string }> {
  const value = identifier.trim();
  let userId: string | null = null;

  if (value.includes("@")) {
    const user = await prisma.user.findFirst({
      where: { email: { equals: value, mode: "insensitive" } },
      select: { id: true },
    });
    userId = user?.id ?? null;
  } else {
    userId = value;
  }

  if (!userId) return { ok: false, error: ASSIGNEE_NOT_MEMBER_ERROR };

  const member = await prisma.projectMember.findUnique({
    where: { userId_projectId: { userId, projectId } },
    select: { userId: true },
  });
  if (!member) return { ok: false, error: ASSIGNEE_NOT_MEMBER_ERROR };
  return { ok: true, userId };
}
