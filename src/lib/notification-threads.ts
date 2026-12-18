// Collapse several notifications about the same issue into one row (UX review #3).
// Input is newest-first; each thread is led by its newest notification and keeps
// the rest in order. Threads keep the position of their newest item, and
// notifications with no issue (board mentions) always stand alone.

export interface ThreadableNotification {
  id: string;
  read: boolean;
  issue: { key: string } | null;
}

export interface NotificationThread<T extends ThreadableNotification> {
  lead: T;
  earlier: T[];
}

export function threadByIssue<T extends ThreadableNotification>(items: T[]): NotificationThread<T>[] {
  const threads: NotificationThread<T>[] = [];
  const byIssue = new Map<string, NotificationThread<T>>();
  for (const item of items) {
    const key = item.issue?.key;
    const existing = key ? byIssue.get(key) : undefined;
    if (existing) {
      existing.earlier.push(item);
      continue;
    }
    const thread = { lead: item, earlier: [] as T[] };
    threads.push(thread);
    if (key) byIssue.set(key, thread);
  }
  return threads;
}
