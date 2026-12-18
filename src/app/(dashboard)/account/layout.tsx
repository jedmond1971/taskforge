import { PAGE_WIDTH } from "@/components/ui/page-width";
import { requireUser } from "@/lib/auth";
import { AccountHeader } from "./AccountHeader";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  await requireUser();

  return (
    <div className={PAGE_WIDTH.narrow}>
      <AccountHeader />
      {children}
    </div>
  );
}
