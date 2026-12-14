"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Projects offered by the header's Create Issue dialog when it is opened outside a
 * project (JFR-202): the caller's open projects, the same scope as the Projects page.
 * It only lists them; `createIssue` still enforces `canEditIssues` on the chosen one.
 */
export async function getCreateIssueProjects(): Promise<{ key: string; name: string }[]> {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  return prisma.project.findMany({
    where: { members: { some: { userId: session.user.id } }, isClosed: false },
    select: { key: true, name: true },
    orderBy: { updatedAt: "desc" },
  });
}
