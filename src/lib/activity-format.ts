import { stripHtml, truncateText } from "@/lib/text";

/**
 * Turns a field value into the string an ActivityLog row stores.
 * Dates are stored as a plain `YYYY-MM-DD` (due dates are date-only, kept at UTC
 * midnight) — `String(date)` produced "Thu Dec 03 2026 00:00:00 GMT+0000 (…)" (JFR-202).
 */
export function toActivityValue(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  if (Array.isArray(raw)) return raw.map((v) => toActivityValue(v)).join(", ");
  return String(raw);
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Decodes the HTML entities TipTap/DOMPurify emit, so text shows "a < b", not "a &lt; b". */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** Plain text of a stored HTML value, for display as React text (never as HTML). */
export function htmlToText(html: string): string {
  return decodeEntities(stripHtml(html)).replace(/\s+/g, " ").trim();
}

const DATE_FIELDS = new Set(["due date", "dueDate"]);

/**
 * Display form of a stored activity value. Due dates read both the current
 * `YYYY-MM-DD` form and legacy `Date.toString()` rows written before JFR-202.
 */
export function formatActivityValue(field: string | null, value: string | null, max = 60): string {
  if (!value) return "–";
  if (field && DATE_FIELDS.has(field)) {
    const iso = /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
    const parsed = iso ? new Date(`${iso}T00:00:00Z`) : new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    }
  }
  return truncateText(htmlToText(value), max);
}
