import { loadRunPage } from "@powerloom/core";
import { RunDetail, RunRerun } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { NoVault } from "@/components/NoVault";
import { loadAgentColors } from "@/lib/loadAgentColors";
import { agentsUrl } from "@/lib/agentsUrl";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { obsidianLink } from "@/lib/obsidian";
import { runHrefs } from "@/lib/runHrefs";
import { listRunRecordings } from "@/lib/runRecordings";
import { getUsageStore } from "@/lib/usage";
import { RerunTaskButton } from "@/app/items/RerunTaskButton";
import { StopTaskButton } from "@/app/items/StopTaskButton";
import { loadRunEvents } from "./actions";

export const dynamic = "force-dynamic";

// One run (RunDetail). A run of another vault is not found: every page shows only the vault picked at the top.
export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Agents" />;
  }

  const runId = Number((await params).id);
  const data = Number.isInteger(runId) ? await loadRunPage(getDb(), getUsageStore(), runId, vault) : null;

  if (!data) {
    notFound();
  }

  const { run, task } = data;
  const crumbs = [{ label: "Agents", href: agentsUrl({ tab: "overview" }) }, { label: "Runs", href: agentsUrl({ tab: "runs", agent: run.stage }) }, { label: `RUN-${run.id}` }];
  const rerun = <RunRerun task={task} isRunning={run.outcome === "running"} RerunButton={RerunTaskButton} StopButton={StopTaskButton} />;

  return <RunDetail data={data} palette={await loadAgentColors()} crumbs={crumbs} hrefs={runHrefs} rerun={rerun} loadRunEvents={loadRunEvents} noteHref={obsidianLink} recordings={await listRunRecordings(run.id)} />;
}
