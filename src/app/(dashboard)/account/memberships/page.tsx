import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { MonoMeta } from "@/components/ui/mono-meta";
import { Empty, Panel, roleLabel } from "../panel";

export default async function AccountMembershipsPage() {
  const session = await requireUser();

  // Own data only: every query is keyed on the session user's id.
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      orgMembers: {
        select: { role: true, org: { select: { id: true, name: true } } },
        orderBy: { createdAt: "asc" },
      },
      projectMembers: {
        select: {
          role: true,
          project: { select: { key: true, name: true, isClosed: true } },
        },
        orderBy: { project: { name: "asc" } },
      },
      groupMemberships: {
        select: { group: { select: { id: true, name: true, org: { select: { name: true } } } } },
      },
    },
  });

  if (!user) return null;

  return (
    <>
      <Panel title="Organizations">
        {user.orgMembers.length === 0 ? (
          <Empty>You are not a member of any organization.</Empty>
        ) : (
          <ul className="divide-y divide-border-soft">
            {user.orgMembers.map((m) => (
              <li key={m.org.id} className="flex items-center justify-between py-2 text-sm">
                <span className="text-foreground">{m.org.name}</span>
                <MonoMeta>{roleLabel(m.role)}</MonoMeta>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Projects">
        {user.projectMembers.length === 0 ? (
          <Empty>You are not a member of any project.</Empty>
        ) : (
          <ul className="divide-y divide-border-soft">
            {user.projectMembers.map((m) => (
              <li key={m.project.key} className="flex items-center justify-between gap-3 py-2 text-sm">
                <Link href={`/projects/${m.project.key}/board`} className="min-w-0 truncate text-foreground hover:underline">
                  {m.project.name}
                  <MonoMeta className="ml-2">{m.project.key}</MonoMeta>
                  {m.project.isClosed && <MonoMeta className="ml-2">Closed</MonoMeta>}
                </Link>
                <MonoMeta className="flex-shrink-0">{roleLabel(m.role)}</MonoMeta>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Groups">
        {user.groupMemberships.length === 0 ? (
          <Empty>You are not in any group.</Empty>
        ) : (
          <ul className="divide-y divide-border-soft">
            {user.groupMemberships.map(({ group }) => (
              <li key={group.id} className="flex items-center justify-between py-2 text-sm">
                <span className="text-foreground">{group.name}</span>
                <MonoMeta>{group.org.name}</MonoMeta>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
