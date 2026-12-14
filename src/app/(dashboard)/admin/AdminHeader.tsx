"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";

// One entry per admin section. Each sub-page gets its own title and the tab bar
// lets an admin move between sections without going back to the overview (JFR-202).
const SECTIONS = [
  { href: "/admin", label: "Overview", title: "Administration", subtitle: "Manage users and projects across JedForge" },
  { href: "/admin/users", label: "Users", title: "Users", subtitle: "Create, edit and manage user accounts and roles" },
  { href: "/admin/orgs", label: "Organizations", title: "Organizations", subtitle: "Create organizations and manage their members" },
  { href: "/admin/projects", label: "Projects", title: "Projects", subtitle: "View and manage every project on the platform" },
  { href: "/admin/invites", label: "Invites", title: "Invites", subtitle: "Send and manage organization invites" },
  { href: "/admin/audit-log", label: "Audit Log", title: "Audit Log", subtitle: "Permanent record of all admin actions" },
  { href: "/admin/alerting", label: "Alerting", title: "Owner Alerting", subtitle: "Check alert configuration and send a test alert for every rule" },
  { href: "/admin/storage", label: "Storage", title: "Storage Marker", subtitle: "Check that the attachment bucket belongs to this database" },
] as const;

function sectionFor(pathname: string) {
  return (
    SECTIONS.slice(1).find((s) => pathname === s.href || pathname.startsWith(`${s.href}/`)) ?? SECTIONS[0]
  );
}

export function AdminHeader() {
  const pathname = usePathname();
  const current = sectionFor(pathname);

  return (
    <div className="space-y-4">
      <PageHeader eyebrow={current.href === "/admin" ? undefined : "Admin"} title={current.title} subtitle={current.subtitle} />
      <nav aria-label="Admin sections" className="flex gap-1 overflow-x-auto -mx-6 px-6 scrollbar-none border-b border-border-soft">
        {SECTIONS.map((s) => {
          const active = s.href === current.href;
          return (
            <Link
              key={s.href}
              href={s.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap min-h-[44px] flex items-center",
                active
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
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
