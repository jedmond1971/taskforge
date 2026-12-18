import { PAGE_WIDTH } from "@/components/ui/page-width";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Users, GitBranch, Archive } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { reopenProject } from "../closed-actions";


async function getClosedProjects(userId: string, isAdmin: boolean) {
  if (isAdmin) {
    return prisma.project.findMany({
      where: { isClosed: true },
      include: {
        _count: { select: { members: true, issues: true } },
        members: {
          where: { userId },
          select: { role: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    });
  }
  return prisma.project.findMany({
    where: { isClosed: true, members: { some: { userId } } },
    include: {
      _count: { select: { members: true, issues: true } },
      members: {
        where: { userId },
        select: { role: true },
      },
    },
    orderBy: { updatedAt: "desc" },
  });
}

export default async function ClosedProjectsPage() {
  const session = await requireUser();

  const isAdmin = session.user.role === "ADMIN";
  const projects = await getClosedProjects(session.user.id, isAdmin);

  return (
    <div className={PAGE_WIDTH.standard}>
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold text-foreground">Closed Projects</h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          {projects.length} closed project{projects.length !== 1 ? "s" : ""}
        </p>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon={Archive}
          title="No closed projects"
          message="Projects you close will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {projects.map((project) => {
            const myRole = project.members[0]?.role;
            return (
              <Card
                key={project.id}
                className="bg-surface border-border-soft h-full"
              >
                <CardContent className="pt-5">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-muted-foreground/60 flex items-center justify-center flex-shrink-0">
                        <span className="text-sm font-bold text-white">{project.key.slice(0, 2)}</span>
                      </div>
                      <div>
                        <h3 className="font-semibold text-foreground">{project.name}</h3>
                        <Badge
                          variant="outline"
                          className="text-xs border-input text-muted-foreground mt-0.5"
                        >
                          {project.key}
                        </Badge>
                      </div>
                    </div>
                    {myRole && (
                      <Badge
                        variant="outline"
                        className="text-xs border-input text-muted-foreground"
                      >
                        {{ PROJECT_LEAD: "Project Lead", TEAM_MEMBER: "Team Member", VIEWER: "Viewer" }[myRole] ?? myRole}
                      </Badge>
                    )}
                  </div>

                  {project.description && (
                    <p className="text-muted-foreground text-sm mb-4 line-clamp-2">
                      {project.description}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4 text-muted-foreground text-xs">
                      <span className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        {project._count.members} member{project._count.members !== 1 ? "s" : ""}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <GitBranch className="w-3.5 h-3.5" />
                        {project._count.issues} issue{project._count.issues !== 1 ? "s" : ""}
                      </span>
                    </div>
                    <form action={reopenProject}>
                      <input type="hidden" name="projectId" value={project.id} />
                      <button
                        type="submit"
                        disabled={!isAdmin}
                        className={
                          isAdmin
                            ? "text-xs px-3 py-1.5 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium"
                            : "text-xs px-3 py-1.5 rounded-md bg-primary text-primary-foreground font-medium opacity-40 cursor-not-allowed"
                        }
                      >
                        Re-Open This Project
                      </button>
                    </form>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
