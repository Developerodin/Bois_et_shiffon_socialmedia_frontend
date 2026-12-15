import { PageHeader } from "@/components/ui/page-header";
import { AiModelsTab } from "@/components/settings/ai-models-tab";
import { consoleTitle } from "@/lib/console-title";

export const generateMetadata = consoleTitle("AI Models · Platform admin");

/** Platform-wide, so it lives here rather than in a workspace's Settings (a platform admin may have no workspace). */
export default function AdminModels() {
  return (
    <>
      <PageHeader eyebrow="Platform admin" title="AI Models" />
      <AiModelsTab />
    </>
  );
}
