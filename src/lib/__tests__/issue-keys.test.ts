import { describe, it, expect, vi } from "vitest";

vi.mock("../prisma", () => ({ prisma: {} }));

import { nextIssueKey } from "../issue-keys";

function reader(keys: string[]) {
  const findMany = vi.fn(async () => keys.map((key) => ({ key })));
  return { db: { issue: { findMany } } as never, findMany };
}

describe("nextIssueKey (JFR-203)", () => {
  it("uses the numeric max, not string order or creation order", async () => {
    // Seeded rows share one createdAt, so "latest" was arbitrary (PL-3 here)
    // and the old code produced PL-4, which already existed.
    const { db } = reader(["PL-3", "PL-6", "PL-1", "PL-10", "PL-9"]);
    await expect(nextIssueKey("PL", db)).resolves.toBe("PL-11");
  });

  it("starts at 1 for an empty project and ignores malformed keys", async () => {
    await expect(nextIssueKey("NEW", reader([]).db)).resolves.toBe("NEW-1");
    await expect(nextIssueKey("PL", reader(["PL-x", "PL-2"]).db)).resolves.toBe("PL-3");
  });

  it("reads through the client it is given (the caller's transaction)", async () => {
    const { db, findMany } = reader(["MA-1"]);
    await nextIssueKey("MA", db);
    expect(findMany).toHaveBeenCalledWith({ where: { key: { startsWith: "MA-" } }, select: { key: true } });
  });
});
