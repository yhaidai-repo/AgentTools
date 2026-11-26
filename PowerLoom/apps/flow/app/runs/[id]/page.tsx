import { loadRunPage, obsidianLink } from "@powerloom/core";
import { RunDetail, RunRerun } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { NoVault } from "@/components/NoVault";
import { RerunTaskButton } from "@/components/RerunTaskButton";
import { StopTaskButton } from "@/components/StopTaskButton";
import { loadAgentColors } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { runHrefs } from "@/lib/runHrefs";
import { getUsageStore } from "@/lib/usage";
import { loadRunEvents } from "./actions";

export const dynamic = "force-dynamic";

// One run (RunDetail), the same page as in the web app (KI-025). A run of another vault is not found: every page shows only
// the vault picked in the web app.
export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Runs" />;
  }

  const runId = Number((await params).id);
  const data = Number.isInteger(runId) ? await loadRunPage(getDb(), getUsageStore(), runId, vault) : null;

  if (!data) {
    notFound();
  }

  const { run, task } = data;
  const crumbs = [{ label: "Runs", href: "/runs" }, { label: `RUN-${run.id}` }];
  const rerun = <RunRerun task={task} isRunning={run.outcome === "running"} RerunButton={RerunTaskButton} StopButton={StopTaskButton} />;

  return (
    <div className="ui-views">
      <RunDetail data={data} palette={await loadAgentColors()} crumbs={crumbs} hrefs={runHrefs} rerun={rerun} loadRunEvents={loadRunEvents} noteHref={obsidianLink} />
    </div>
  );
}
