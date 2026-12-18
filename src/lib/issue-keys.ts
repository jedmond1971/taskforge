import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

type KeyReader = Pick<Prisma.TransactionClient, "issue">;

/**
 * Next free key for a project: one past the highest existing number.
 *
 * Fetches all keys and computes the numeric max in JS to avoid lexicographic
 * sort issues (e.g. "TFE-9" > "TFE-10" in string order) and Prisma/Postgres type
 * casting problems with raw parameterized SUBSTRING queries. Never derive the
 * number from the most recently created issue: rows created in the same
 * instant (a seed, an import) tie on createdAt, which picked an arbitrary key
 * and made every UI create in a freshly seeded project fail on the unique
 * constraint (found in the Anvil sandbox, JFR-203).
 *
 * Pass a transaction client to read inside the caller's transaction.
 */
export async function nextIssueKey(projectKey: string, db: KeyReader = prisma): Promise<string> {
  const prefix = `${projectKey}-`;
  const issues = await db.issue.findMany({
    where: { key: { startsWith: prefix } },
    select: { key: true },
  });

  const maxNum = issues.reduce((max, { key }) => {
    const n = parseInt(key.slice(prefix.length), 10);
    return isNaN(n) ? max : Math.max(max, n);
  }, 0);

  return `${prefix}${maxNum + 1}`;
}

export async function generateIssueKey(projectKey: string): Promise<string> {
  return nextIssueKey(projectKey);
}

export async function generateIssueKeyWithRetry(
  projectKey: string,
  maxRetries = 5
): Promise<string> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const key = await generateIssueKey(projectKey);
    const exists = await prisma.issue.findUnique({ where: { key }, select: { key: true } });
    if (!exists) return key;
  }
  throw new Error(`Could not generate a unique issue key for project ${projectKey} after ${maxRetries} attempts`);
}
