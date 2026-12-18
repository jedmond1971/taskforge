import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { ActivityFeed } from "@/components/activity/ActivityFeed";


async function getProjectActivity(projectKey: string, userId: string) {
  const project = await prisma.project.findFirst({
    where: { key: projectKey.toUpperCase(), members: { some: { userId } } },
    select: { id: true },
  });
  if (!project) return null;

  const entries = await prisma.activityLog.findMany({
    where: { issue: { projectId: project.id } },
    include: {
      user: { select: { id: true, name: true } },
      issue: { select: { key: true, title: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return entries;
}

export default async function ActivityPage(props: { params: Promise<{ projectKey: string }> }) {
  const params = await props.params;
  const session = await requireUser();

  const entries = await getProjectActivity(params.projectKey, session.user.id);
  if (!entries) redirect("/projects");

  return (
    <div className="max-w-2xl space-y-4 min-w-0">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Activity</h2>
        <p className="text-muted-foreground text-sm">{entries.length} event{entries.length !== 1 ? "s" : ""}</p>
      </div>
      <div className="bg-surface shadow-[var(--shadow-panel)] rounded-xl p-5">
        <ActivityFeed entries={entries} showIssue />
      </div>
    </div>
  );
}
