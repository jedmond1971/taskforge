// In production, Next replaces the message of any Error thrown inside a Server
// Action with a generic "An error occurred in the Server Components render…"
// text (CLAUDE.md: Server action pitfalls). Showing that in a toast tells the
// user nothing, so fall back to a plain sentence. Real messages (local dev,
// fetch-based API errors, actions returning { success, error }) pass through.
const REDACTED = /Server Components render|omitted in production/i;

export function actionErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message && !REDACTED.test(err.message)) return err.message;
  return fallback;
}
