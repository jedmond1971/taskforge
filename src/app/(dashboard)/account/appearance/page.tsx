import { requireUser } from "@/lib/auth";
import { ThemeChoice } from "@/components/theme/ThemeChoice";
import { Panel } from "../panel";

export default async function AccountAppearancePage() {
  await requireUser();

  return (
    <Panel title="Theme" description="Saved in this browser. System follows your device's light or dark setting.">
      <ThemeChoice />
    </Panel>
  );
}
