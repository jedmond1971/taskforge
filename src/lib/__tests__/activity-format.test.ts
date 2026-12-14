import { describe, it, expect } from "vitest";
import { decodeEntities, formatActivityValue, htmlToText, toActivityValue } from "../activity-format";
import { parse } from "../query/parser";
import { validate } from "../query/validator";

describe("toActivityValue (JFR-202)", () => {
  it("stores a date as YYYY-MM-DD, not Date.toString()", () => {
    expect(toActivityValue(new Date("2026-12-04T00:00:00Z"))).toBe("2026-12-04");
  });

  it("stores null/undefined as empty and joins arrays", () => {
    expect(toActivityValue(null)).toBe("");
    expect(toActivityValue(undefined)).toBe("");
    expect(toActivityValue(["mcp", "api"])).toBe("mcp, api");
    expect(toActivityValue("HIGH")).toBe("HIGH");
  });
});

describe("formatActivityValue", () => {
  it("formats the current date form", () => {
    expect(formatActivityValue("due date", "2026-12-04")).toBe("Dec 4, 2026");
  });

  it("formats legacy Date.toString() rows", () => {
    expect(
      formatActivityValue("due date", "Thu Dec 03 2026 00:00:00 GMT+0000 (Coordinated Universal Time)")
    ).toBe("Dec 3, 2026");
  });

  it("shows a dash for an empty value", () => {
    expect(formatActivityValue("due date", "")).toBe("–");
    expect(formatActivityValue("priority", null)).toBe("–");
  });

  it("decodes entities in rich-text values instead of showing &lt;", () => {
    expect(formatActivityValue("description", "<p>second version: a &lt; b</p>")).toBe("second version: a < b");
  });
});

describe("decodeEntities / htmlToText", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeEntities("a &amp; b &#39;c&#39; &#x3C;")).toBe("a & b 'c' <");
  });

  it("leaves unknown entities alone", () => {
    expect(decodeEntities("&bogus;")).toBe("&bogus;");
  });

  it("does not let decoded text turn back into tags", () => {
    // &lt;script&gt; becomes the literal text "<script>"; it is rendered as React text.
    expect(htmlToText("<p>&lt;script&gt;</p>")).toBe("<script>");
  });
});

describe("statusCategory query field (JFR-202)", () => {
  it("parses and validates statusCategory != \"DONE\"", () => {
    const result = parse('statusCategory != "DONE"');
    expect(result.where).toMatchObject({ type: "comparison", field: "statusCategory", operator: "!=" });
    expect(validate(result)).toEqual([]);
  });

  it("rejects an unknown category", () => {
    const errors = validate(parse('statusCategory = "CANCELED"'));
    expect(errors[0]?.message).toMatch(/Invalid statusCategory value/);
  });
});
