// Client-safe copy of the label list (src/lib/board.ts imports Prisma and must stay server-side).
export { LABEL_TEXT } from "./label-text";
export const BOARD_LABEL_VALUES = ["PLANNING", "IDEA", "HEADS_UP", "QUESTION", "DECISION"] as const;
