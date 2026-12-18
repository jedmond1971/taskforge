"use client";

import { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { PageTitleProvider } from "./PageTitleContext";
import { ForgeMark } from "./ForgeMark";
import { CommandPalette } from "./CommandPalette";
import { ShortcutHelp } from "./ShortcutHelp";
import { useShortcut } from "./use-shortcut";
import { Menu } from "lucide-react";
import { useLocalPref } from "@/lib/local-pref";

const SIDEBAR_COLLAPSED_KEY = "jedforge-sidebar-collapsed";

const BOOLS = ["true", "false"] as const;

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // The mobile sidebar overlay belongs to the page it was opened on, so a
  // navigation closes it without an effect.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const sidebarOpen = openedOn === pathname;
  const setSidebarOpen = (open: boolean) => setOpenedOn(open ? pathname : null);
  const [collapsedPref, setCollapsedPref] = useLocalPref(SIDEBAR_COLLAPSED_KEY, BOOLS, "false");
  const collapsed = collapsedPref === "true";

  useShortcut("/", () => {
    if (pathname === "/search") {
      window.dispatchEvent(new CustomEvent("jedforge:focus-search"));
    } else {
      router.push("/search");
    }
  });

  return (
    <PageTitleProvider>
    <div className="flex h-dvh bg-background overflow-hidden">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-20 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div
        className={`fixed lg:relative inset-y-0 left-0 z-30 transition-transform duration-300 lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar
          onClose={() => setSidebarOpen(false)}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsedPref(collapsed ? "false" : "true")}
        />
      </div>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile-only top bar with hamburger */}
        <div className="lg:hidden flex items-center gap-2 px-4 py-3 border-b border-border-soft bg-surface flex-shrink-0">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2.5 text-muted-foreground hover:text-foreground hover:bg-surface-active rounded-lg transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 text-foreground">
            <ForgeMark size={28} className="text-foreground" holeColor="var(--surface)" />
            <span className="text-sm font-semibold">JedForge</span>
          </div>
        </div>

        <Header />

        <main className="flex-1 overflow-y-auto bg-background p-4 sm:p-6">
          <div className="animate-page-in h-full">
            {children}
          </div>
        </main>
      </div>
    </div>
    <CommandPalette />
    <ShortcutHelp />
    </PageTitleProvider>
  );
}
