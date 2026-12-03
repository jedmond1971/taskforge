import type { BoardLabel } from "@prisma/client";

export const LABEL_TEXT: Record<BoardLabel, string> = {
  PLANNING: "Planning",
  IDEA: "Idea",
  HEADS_UP: "Heads-up",
  QUESTION: "Question",
  DECISION: "Decision",
};
