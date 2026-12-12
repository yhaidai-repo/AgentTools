import { listRunRecordings, loadRunPage, obsidianLink, runVaultOf } from "@powerloom/core";
import { OtherVaultPage, RunDetail, RunRerun, otherVaultOf } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { NoVault } from "@/components/NoVault";
import { RerunTaskButton } from "@/components/RerunTaskButton";
import { StopTaskButton } from "@/components/StopTaskButton";
import { loadAgentColors } from "@/lib/agents";
import { vaultChoice } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { runHrefs } from "@/lib/runHrefs";
import { getUsageStore } from "@/lib/usage";
import { loadRunEvents } from "./actions";

export const dynamic = "force-dynamic";

// One run (RunDetail), the same page as in the web app (KI-025). A run of another vault shows which vault it belongs to, with a
// switch to it; every page otherwise shows only the vault picked at the top.
export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { current: vault, vaults } = await vaultChoice();

  if (!vault) {
    return <NoVault title="Runs" />;
  }

  const runId = Number((await params).id);
  const data = Number.isInteger(runId) ? await loadRunPage(getDb(), getUsageStore(), runId, vault) : null;

  const owner = data ? null : otherVaultOf(await runVaultOf(getDb(), runId), vault);

  if (owner) {
    return <OtherVaultPage title={`RUN-${runId}`} vault={owner} canSwitch={vaults.includes(owner)} current={vault} crumbs={[{ label: "Runs", href: "/runs" }, { label: `RUN-${runId}` }]} />;
  }

  if (!data) {
    notFound();
  }

  const { run, task } = data;
  const crumbs = [{ label: "Runs", href: "/runs" }, { label: `RUN-${run.id}` }];
  const rerun = <RunRerun task={task} isRunning={run.outcome === "running"} RerunButton={RerunTaskButton} StopButton={StopTaskButton} />;

  return (
    <div className="ui-views">
      <RunDetail data={data} palette={await loadAgentColors()} crumbs={crumbs} hrefs={runHrefs} rerun={rerun} loadRunEvents={loadRunEvents} noteHref={obsidianLink} recordings={await listRunRecordings(run.id)} />
    </div>
  );
}
