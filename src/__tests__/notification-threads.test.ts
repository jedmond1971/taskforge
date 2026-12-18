import { describe, it, expect } from "vitest";
import { threadByIssue } from "@/lib/notification-threads";

const n = (id: string, issueKey: string | null, read = false) => ({
  id,
  read,
  issue: issueKey ? { key: issueKey } : null,
});

describe("threadByIssue", () => {
  it("folds later notifications about the same issue under the newest one", () => {
    const threads = threadByIssue([n("1", "PL-1"), n("2", "PL-2"), n("3", "PL-1"), n("4", "PL-1")]);
    expect(threads.map((t) => t.lead.id)).toEqual(["1", "2"]);
    expect(threads[0].earlier.map((e) => e.id)).toEqual(["3", "4"]);
    expect(threads[1].earlier).toEqual([]);
  });

  it("never merges notifications that have no issue", () => {
    const threads = threadByIssue([n("1", null), n("2", null)]);
    expect(threads).toHaveLength(2);
  });

  it("keeps the input order of thread leads", () => {
    const threads = threadByIssue([n("a", "X-1"), n("b", null), n("c", "Y-1"), n("d", "X-1")]);
    expect(threads.map((t) => t.lead.id)).toEqual(["a", "b", "c"]);
  });
});
