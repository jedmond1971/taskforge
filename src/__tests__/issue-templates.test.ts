import { describe, expect, it } from "vitest";
import { descriptionTemplate, isUntouchedDescription } from "@/lib/issue-templates";

describe("issue description templates", () => {
  it("has templates for bugs and stories only", () => {
    expect(descriptionTemplate("BUG")).toContain("Steps to reproduce");
    expect(descriptionTemplate("STORY")).toContain("Acceptance criteria");
    expect(descriptionTemplate("TASK")).toBe("");
    expect(descriptionTemplate("EPIC")).toBe("");
  });

  it("treats empty and unfilled templates as untouched", () => {
    expect(isUntouchedDescription("")).toBe(true);
    expect(isUntouchedDescription(null)).toBe(true);
    expect(isUntouchedDescription("<p></p>")).toBe(true);
    expect(isUntouchedDescription(descriptionTemplate("BUG"))).toBe(true);
    // The editor re-serialises the HTML; extra attributes or empty paragraphs don't count as text.
    expect(
      isUntouchedDescription(
        '<p><strong>Steps to reproduce</strong></p><ol><li><p></p></li></ol><p><strong>Expected</strong></p><p></p><p><strong>Actual</strong></p><p></p><p></p>'
      )
    ).toBe(true);
  });

  it("treats any typed text as the user's own", () => {
    expect(isUntouchedDescription("<p>Crashes on save</p>")).toBe(false);
    expect(
      isUntouchedDescription(descriptionTemplate("BUG").replace("<li><p></p>", "<li><p>Open the board</p>"))
    ).toBe(false);
  });
});
