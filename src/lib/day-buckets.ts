// Relative day buckets for lists sorted newest first, in the local time zone.
export type DayBucket = "today" | "yesterday" | "week" | "older";

export const DAY_BUCKET_LABEL: Record<DayBucket, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "Earlier this week",
  older: "Older",
};

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function dayBucket(date: Date, now: Date): DayBucket {
  // Whole calendar days between the two local dates (DST-safe via rounding).
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return "week";
  return "older";
}
