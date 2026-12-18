import { requireUser } from "@/lib/auth";
import { AccountHeader } from "./AccountHeader";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  await requireUser();

  return (
    <div className="max-w-2xl space-y-8">
      <AccountHeader />
      {children}
    </div>
  );
}
