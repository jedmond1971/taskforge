import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

// Folded into the Account area (UX review #23); kept so old links still work.
export default async function SettingsPage() {
  await requireUser();
  redirect("/account/security");
}
