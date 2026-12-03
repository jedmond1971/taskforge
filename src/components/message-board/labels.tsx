import type { BoardTopicStatus } from "@prisma/client";
import { Badge } from "@/components/ui/badge";

export { LABEL_TEXT } from "./label-text";

export function StatusBadge({ status }: { status: BoardTopicStatus }) {
  if (status === "OPEN") return null;
  return <Badge variant={status === "RESOLVED" ? "secondary" : "outline"}>{status === "RESOLVED" ? "Resolved" : "Archived"}</Badge>;
}
