import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AvatarUpload } from "@/components/settings/AvatarUpload";
import { EditNameForm } from "../profile/EditNameForm";
import { Panel } from "./panel";

export default async function AccountProfilePage() {
  const session = await requireUser();

  // Own data only: keyed on the session user's id.
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, avatarUrl: true, role: true, createdAt: true },
  });

  if (!user) return null;

  return (
    <Panel title="Profile">
      <AvatarUpload currentImage={user.avatarUrl} userName={user.name} />
      <EditNameForm initialName={user.name} />
      <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
        <dt className="text-muted-foreground">Email</dt>
        <dd className="text-foreground break-all">{user.email}</dd>
        <dt className="text-muted-foreground">Platform role</dt>
        <dd className="text-foreground">{user.role === "ADMIN" ? "Administrator" : "Member"}</dd>
        <dt className="text-muted-foreground">Member since</dt>
        <dd className="text-foreground">{user.createdAt.toLocaleDateString("en-US", { dateStyle: "long" })}</dd>
      </dl>
    </Panel>
  );
}
