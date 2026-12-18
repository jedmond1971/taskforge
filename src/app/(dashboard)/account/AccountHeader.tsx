"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";

// One Account area in place of the separate /profile and /settings pages, which
// both carried an avatar and a change-password panel (UX review #23).
const SECTIONS = [
  { href: "/account", label: "Profile", subtitle: "Your name, picture and account details" },
  { href: "/account/memberships", label: "Memberships", subtitle: "Organizations, projects and groups you belong to" },
  { href: "/account/security", label: "Security", subtitle: "Password and signed-in sessions" },
  { href: "/account/appearance", label: "Appearance", subtitle: "Theme for this browser" },
] as const;

function sectionFor(pathname: string) {
  return SECTIONS.slice(1).find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`)) ?? SECTIONS[0];
}

export function AccountHeader() {
  const pathname = usePathname();
  const current = sectionFor(pathname);

  return (
    <div className="space-y-4">
      <PageHeader title="Account" subtitle={current.subtitle} />
      <nav aria-label="Account sections" className="flex gap-1 overflow-x-auto scrollbar-none border-b border-border-soft">
        {SECTIONS.map((s) => {
          const active = s.href === current.href;
          return (
            <Link
              key={s.href}
              href={s.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap min-h-[44px] flex items-center",
                active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {s.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
