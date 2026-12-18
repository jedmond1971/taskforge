import { describe, expect, it } from "vitest";
import { dayBucket } from "@/lib/day-buckets";

describe("dayBucket", () => {
  const now = new Date(2026, 11, 18, 9, 30); // local time

  it("splits by local calendar day, not 24-hour spans", () => {
    expect(dayBucket(new Date(2026, 11, 18, 0, 5), now)).toBe("today");
    expect(dayBucket(new Date(2026, 11, 17, 23, 55), now)).toBe("yesterday");
    expect(dayBucket(new Date(2026, 11, 17, 0, 1), now)).toBe("yesterday");
  });

  it("groups the rest of the week and older", () => {
    expect(dayBucket(new Date(2026, 11, 16, 12), now)).toBe("week");
    expect(dayBucket(new Date(2026, 11, 12, 12), now)).toBe("week");
    expect(dayBucket(new Date(2026, 11, 11, 12), now)).toBe("older");
  });

  it("treats clock skew into the future as today", () => {
    expect(dayBucket(new Date(2026, 11, 18, 10), now)).toBe("today");
  });
});
