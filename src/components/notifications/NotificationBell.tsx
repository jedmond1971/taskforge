"use client";

import { useState, useEffect, useRef } from "react";
import { Bell } from "lucide-react";
import { getUnreadCount } from "@/app/(dashboard)/notifications/actions";
import { NotificationDropdown } from "./NotificationDropdown";
import { OPEN_PALETTE_EVENT } from "@/components/layout/CommandPalette";

export function NotificationBell() {
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    getUnreadCount().then(setUnreadCount).catch(console.error);
    // "Mark all read" on /notifications clears the badge without a reload.
    const onAllRead = () => setUnreadCount(0);
    window.addEventListener("jedforge:notifications-read", onAllRead);
    return () => window.removeEventListener("jedforge:notifications-read", onAllRead);
  }, []);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    // Escape closes the popover, and so does opening the command palette: it used
    // to stay open behind the palette (JFR-202).
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      } else if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        setOpen(false);
      }
    }
    function handlePaletteOpen() {
      setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener(OPEN_PALETTE_EVENT, handlePaletteOpen);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener(OPEN_PALETTE_EVENT, handlePaletteOpen);
    };
  }, [open]);

  function handleUnreadCountChange(delta: number) {
    setUnreadCount((n) => Math.max(0, n + delta));
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        aria-expanded={open}
        className="relative p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-surface-active transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground px-0.5 leading-none">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-50">
          <NotificationDropdown onUnreadCountChange={handleUnreadCountChange} />
        </div>
      )}
    </div>
  );
}
