import { loadRunPage, runVaultOf } from "@powerloom/core";
import { OtherVaultPage, RunDetail, RunRerun, otherVaultOf } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { NoVault } from "@/components/NoVault";
import { loadAgentColors } from "@/lib/loadAgentColors";
import { agentsUrl } from "@/lib/agentsUrl";
import { vaultChoice } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { obsidianLink } from "@/lib/obsidian";
import { runHrefs } from "@/lib/runHrefs";
import { listRunRecordings } from "@/lib/runRecordings";
import { getUsageStore } from "@/lib/usage";
import { RerunTaskButton } from "@/app/items/RerunTaskButton";
import { StopTaskButton } from "@/app/items/StopTaskButton";
import { loadRunEvents } from "./actions";

export const dynamic = "force-dynamic";

// One run (RunDetail). A run of another vault shows which vault it belongs to, with a switch to it; every page otherwise shows only the vault picked at the top.
export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { current: vault, vaults } = await vaultChoice();

  if (!vault) {
    return <NoVault title="Agents" />;
  }

  const runId = Number((await params).id);
  const data = Number.isInteger(runId) ? await loadRunPage(getDb(), getUsageStore(), runId, vault) : null;

  const owner = data ? null : otherVaultOf(await runVaultOf(getDb(), runId), vault);

  if (owner) {
    return <OtherVaultPage title={`RUN-${runId}`} vault={owner} canSwitch={vaults.includes(owner)} current={vault} crumbs={[{ label: "Agents", href: agentsUrl({ tab: "overview" }) }, { label: "Runs", href: agentsUrl({ tab: "runs" }) }, { label: `RUN-${runId}` }]} />;
  }

  if (!data) {
    notFound();
  }

  const { run, task } = data;
  const crumbs = [{ label: "Agents", href: agentsUrl({ tab: "overview" }) }, { label: "Runs", href: agentsUrl({ tab: "runs", agent: run.stage }) }, { label: `RUN-${run.id}` }];
  const rerun = <RunRerun task={task} isRunning={run.outcome === "running"} RerunButton={RerunTaskButton} StopButton={StopTaskButton} />;

  return <RunDetail data={data} palette={await loadAgentColors()} crumbs={crumbs} hrefs={runHrefs} rerun={rerun} loadRunEvents={loadRunEvents} noteHref={obsidianLink} recordings={await listRunRecordings(run.id)} />;
}
