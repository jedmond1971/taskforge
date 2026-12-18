import { requireUser } from "@/lib/auth";
import { ChangePasswordForm } from "../../settings/ChangePasswordForm";
import { Panel } from "../panel";

export default async function AccountSecurityPage() {
  await requireUser();

  return (
    <Panel
      title="Change password"
      description="Other active sessions (other browsers or devices) will be signed out immediately. This session stays active."
    >
      <ChangePasswordForm />
    </Panel>
  );
}
