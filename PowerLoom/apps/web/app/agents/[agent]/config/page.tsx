import { BLOCKER_KINDS, CHAT_HOLDER, readAgentScheduleZone, readVaultActionListings, readVaults } from "@powerloom/core";
import { customActionVaults } from "@/lib/customActions";
import { getDb } from "@/lib/db";
import { taskTypeChoices } from "@/lib/taskTypes";
import { isPaused, isRemovable, modelCatalog } from "@agenttools/config";
import { readPromptFile } from "@/lib/promptFiles";
import { loadPromptVersions } from "@/lib/promptVersions";
import { notFound } from "next/navigation";
import { NoVault } from "@/components/NoVault";
import { getAgentConfig } from "@/lib/agentConfig";
import { connectedModels, loadAiProviders } from "@/lib/aiProviders";
import { loadAgentTotals } from "@/lib/agentTotals";
import { budgetReservedToday, spendToday } from "@/lib/budgetUsage";
import { currentVault } from "@/lib/currentVault";
import { fixedPeriodStart } from "@/lib/ranges";
import { loadRunCounts } from "@/lib/runCounts";
import { loadRunningRuns } from "@/lib/runningRuns";
import { loadSkillCatalog, skillFolders } from "@/lib/skills";
import { AgentForm } from "./AgentForm";
import { AgentHeader } from "./AgentHeader";

// From core on the server: the form is a client component, and core pulls in the database driver.
// The header's period: long enough to say how the agent does (user decision 2026-10-18).
const HEADER_RANGE = "30d";

export const dynamic = "force-dynamic";

export default async function AgentConfigPage({ params }: { params: Promise<{ agent: string }> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Agents" />;
  }

  const { agent: agentId } = await params;
  const store = getAgentConfig();
  const agent = await store.get(agentId);

  if (!agent) {
    notFound();
  }

  const since = fixedPeriodStart(HEADER_RANGE, new Date());
  const agents = await store.list();
  const spend = await spendToday({ agent: agent.id });
  const scheduleZone = await readAgentScheduleZone(getDb());

  return (
    <>
      <AgentHeader
        agent={agent}
        agents={agents}
        totals={(await loadAgentTotals(since, vault)).get(agent.id)}
        counts={(await loadRunCounts(since, vault)).get(agent.id)}
        spentTodayUsd={spend.costUsd}
        estimatedRuns={spend.estimatedRuns}
        budgetReservedUsd={await budgetReservedToday(agent.id)}
        paused={isPaused(await store.getGlobal())}
        running={await loadRunningRuns(agent.id, vault)}
        scheduleZone={scheduleZone}
      />
      <AgentForm
        agent={agent}
        removable={isRemovable(agent)}
        promptFile={await readPromptFile(agent.id)}
        promptVersions={(await loadPromptVersions(agent.id)).map((row) => ({ version: row.version, text: row.text, createdAt: row.createdAt }))}
        catalog={connectedModels(modelCatalog(), await loadAiProviders())}
        skills={await loadSkillCatalog()}
        skillFolders={await skillFolders()}
        blockerKinds={BLOCKER_KINDS}
        taskTypes={await taskTypeChoices()}
        startable={agents.filter((other) => other.id !== agent.id).map((other) => ({ id: other.id, label: other.label }))}
        spentTodayUsd={spend.costUsd}
        estimatedRuns={spend.estimatedRuns}
        customActions={customActionVaults(await readVaultActionListings(getDb()), agent.capabilities)}
        vaults={agent.id === CHAT_HOLDER ? (await readVaults(getDb())).map((row) => row.name) : undefined}
        scheduleZone={scheduleZone}
      />
    </>
  );
}
