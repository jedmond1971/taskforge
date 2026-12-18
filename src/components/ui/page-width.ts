// One width scale for dashboard pages (UX review #22: layout system). Pages
// pick a width by what they hold instead of choosing their own max-w, and all
// of them sit left-aligned inside the shell's padding, so moving between pages
// doesn't shift the content.
//
// - narrow:   forms and settings (Account, Org settings)
// - reading:  text and threads (Docs hub, Message board, Notifications)
// - standard: card and list overviews (Projects)
// - wide:     dashboards (Home)
// - boards and tables (Board, Issues, Admin) use the full width: no class.
export const PAGE_WIDTH = {
  narrow: "max-w-2xl space-y-6",
  reading: "max-w-3xl space-y-6",
  standard: "max-w-5xl space-y-6",
  wide: "max-w-6xl space-y-6 sm:space-y-8",
} as const;
