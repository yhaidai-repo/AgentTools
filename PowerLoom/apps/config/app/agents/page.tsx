import { FRAMEWORK_ID } from "@powerloom/core";
import { FrameworkForm } from "@/app/settings/FrameworkForm";
import { GlobalAgentForm } from "@/app/settings/GlobalAgentForm";
import { CapacityCard } from "@/app/settings/OperationsCards";
import { getAgentConfig } from "@/lib/agentConfig";
import { managementUrl } from "@/lib/appUrls";
import { spendToday } from "@/lib/budgetUsage";
import { readPromptFile } from "@/lib/promptFiles";
import { loadPromptVersions } from "@/lib/promptVersions";

export const dynamic = "force-dynamic";

// The agents' shared settings: the daily budget and the shared framework their prompts pull in.
export default async function AgentsPage() {
  const global = await getAgentConfig().getGlobal();
  const versions = await loadPromptVersions(FRAMEWORK_ID);
  const spend = await spendToday();

  return (
    <>
      <GlobalAgentForm global={global} spentTodayUsd={spend.costUsd} estimatedRuns={spend.estimatedRuns} agentsUrl={`${managementUrl()}/agents`} />
      <CapacityCard />
      <FrameworkForm
        stored={global.framework ?? ""}
        storedVersion={global.frameworkVersion ?? 0}
        file={await readPromptFile(FRAMEWORK_ID)}
        versions={versions.map((row) => ({ version: row.version, text: row.text, createdAt: row.createdAt }))}
        replacedAt={global.frameworkReplacedAt}
      />
    </>
  );
}
