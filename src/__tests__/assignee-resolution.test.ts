import { describe, it, expect, vi, beforeEach } from "vitest";

const { findFirst, findUnique } = vi.hoisted(() => ({ findFirst: vi.fn(), findUnique: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findFirst }, projectMember: { findUnique } },
}));

import { resolveProjectAssignee, ASSIGNEE_NOT_MEMBER_ERROR } from "@/lib/assignee";

describe("resolveProjectAssignee (AIHUB-6)", () => {
  beforeEach(() => {
    findFirst.mockReset();
    findUnique.mockReset();
  });

  it("resolves a member's email to their user id", async () => {
    findFirst.mockResolvedValue({ id: "u1" });
    findUnique.mockResolvedValue({ userId: "u1" });
    const r = await resolveProjectAssignee(" Bot@Example.com ", "p1");
    expect(r).toEqual({ ok: true, userId: "u1" });
    expect(findFirst).toHaveBeenCalledWith({
      where: { email: { equals: "Bot@Example.com", mode: "insensitive" } },
      select: { id: true },
    });
  });

  it("accepts a user id without an email lookup", async () => {
    findUnique.mockResolvedValue({ userId: "u2" });
    expect(await resolveProjectAssignee("u2", "p1")).toEqual({ ok: true, userId: "u2" });
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("rejects an unknown email and a non-member identically", async () => {
    findFirst.mockResolvedValue(null);
    expect(await resolveProjectAssignee("nobody@example.com", "p1")).toEqual({
      ok: false,
      error: ASSIGNEE_NOT_MEMBER_ERROR,
    });
    findUnique.mockResolvedValue(null);
    expect(await resolveProjectAssignee("u3", "p1")).toEqual({
      ok: false,
      error: ASSIGNEE_NOT_MEMBER_ERROR,
    });
  });
});
