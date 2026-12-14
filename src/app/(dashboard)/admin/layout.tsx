import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AdminHeader } from "./AdminHeader";


export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireUser();
  if (session.user.role !== "ADMIN") redirect("/");

  return (
    <div className="space-y-6">
      <AdminHeader />
      {children}
    </div>
  );
}
