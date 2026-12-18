import type { IssueType } from "@prisma/client";

// Description templates per issue type (UX review #8). Only used when
// creating an issue: the form fills the template in while the description is
// empty or still an untouched template, and never overwrites real text.
const TEMPLATES: Partial<Record<IssueType, string>> = {
  BUG:
    "<p><strong>Steps to reproduce</strong></p><ol><li><p></p></li></ol>" +
    "<p><strong>Expected</strong></p><p></p>" +
    "<p><strong>Actual</strong></p><p></p>",
  STORY:
    "<p><strong>As a</strong> … <strong>I want</strong> … <strong>so that</strong> …</p>" +
    "<p><strong>Acceptance criteria</strong></p><ul><li><p></p></li></ul>",
};

export function descriptionTemplate(type: IssueType): string {
  return TEMPLATES[type] ?? "";
}

// Text content with all whitespace removed, so the comparison survives the
// editor re-serialising the HTML (attributes, empty paragraphs, spacing).
function textOf(html: string): string {
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;|\s+/g, "");
}

const TEMPLATE_TEXTS = new Set(
  Object.values(TEMPLATES).map((t) => textOf(t as string))
);

/** True when the description holds no text of the user's own: empty, or a template nobody filled in. */
export function isUntouchedDescription(html: string | null | undefined): boolean {
  const text = textOf(html ?? "");
  return text === "" || TEMPLATE_TEXTS.has(text);
}
