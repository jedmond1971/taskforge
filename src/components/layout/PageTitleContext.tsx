"use client";

import { createContext, useContext, useState, useEffect } from "react";
import { usePathname } from "next/navigation";

type TitleEntry = { title: string; path: string } | null;

type PageTitleContextValue = {
  entry: TitleEntry;
  setEntry: (update: TitleEntry | ((prev: TitleEntry) => TitleEntry)) => void;
};

const PageTitleContext = createContext<PageTitleContextValue>({
  entry: null,
  setEntry: () => {},
});

export function PageTitleProvider({ children }: { children: React.ReactNode }) {
  const [entry, setEntry] = useState<TitleEntry>(null);

  return (
    <PageTitleContext.Provider value={{ entry, setEntry }}>
      {children}
    </PageTitleContext.Provider>
  );
}

/**
 * The current page's title, or null. A title only counts for the path that set it,
 * so a stale one from the previous page is never shown. This replaces a reset effect
 * on pathname change, which ran after the page's own SetPageTitle effect on a hard
 * load and wiped it, leaving a raw cuid as the last breadcrumb (JFR-202).
 */
export function usePageTitle() {
  const { entry } = useContext(PageTitleContext);
  const pathname = usePathname();
  return { title: entry && entry.path === pathname ? entry.title : null };
}

export function useSetPageTitle(title: string | null) {
  const { setEntry } = useContext(PageTitleContext);
  const pathname = usePathname();

  useEffect(() => {
    if (title === null) return;
    const mine = { title, path: pathname };
    setEntry(mine);
    // Clear only our own entry, so a page that mounted after us keeps its title.
    return () => setEntry((prev) => (prev === mine ? null : prev));
  }, [title, pathname, setEntry]);
}

export function SetPageTitle({ title }: { title: string | null }) {
  useSetPageTitle(title);
  return null;
}
