import { requireUser } from "@/lib/auth";
import { getIssuesHierarchy } from "@/app/(dashboard)/projects/[projectKey]/actions";
import { HierarchyView } from "@/components/issues/HierarchyView";


interface PageProps {
  params: Promise<{ projectKey: string }>;
}

export default async function HierarchyPage(props: PageProps) {
  const params = await props.params;
  await requireUser();

  const issues = await getIssuesHierarchy(params.projectKey);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-foreground">
          Hierarchy
        </h2>
        <p className="text-muted-foreground text-sm">
          {issues.length} issue{issues.length !== 1 ? "s" : ""}
        </p>
      </div>
      <HierarchyView issues={issues} projectKey={params.projectKey} />
    </div>
  );
}
