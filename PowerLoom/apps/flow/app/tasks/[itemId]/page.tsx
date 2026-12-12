import { ACCEPT_ANY_FILE } from "@powerloom/attachments/src/limits";
import { loadRunTotals, taskRunRecordings, type ItemPage } from "@powerloom/core";
import { ItemView, TaskRecordings, type ItemActions, type ItemParts } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { CancelTaskButton } from "@/components/CancelTaskButton";
import { ContinueTask } from "@/components/ContinueTask";
import { DeleteItemButton } from "@/components/DeleteItemButton";
import { NoVault } from "@/components/NoVault";
import { RerunTaskButton } from "@/components/RerunTaskButton";
import { RunWatch } from "@/components/RunWatch";
import { StopTaskButton } from "@/components/StopTaskButton";
import { loadAgentLabel } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { loadItemPage, loadResult } from "@/lib/itemPage";
import { STEP_TARGET_ACTIONS } from "@/lib/stepTargetActions";
import { taskHrefs } from "@/lib/taskHrefs";
import { getUsageStore } from "@/lib/usage";
import { attachTaskFiles, closeItem, editTaskAction, saveTaskNotes, setTaskPriority, submitFindingAction } from "../actions";

export const dynamic = "force-dynamic";

const ACTIONS: ItemActions = {
  close: closeItem,
  edit: editTaskAction,
  setPriority: setTaskPriority,
  saveNotes: saveTaskNotes,
  attach: attachTaskFiles,
  submitFinding: submitFindingAction,
  stepTargets: STEP_TARGET_ACTIONS,
};

const PARTS: ItemParts = { RerunButton: RerunTaskButton, StopButton: StopTaskButton, CancelButton: CancelTaskButton, DeleteButton: DeleteItemButton, accept: ACCEPT_ANY_FILE };

// One task (ItemView), the same page as in the web app, whether or not it belongs to a PBI. A task of another vault is not
// found: every page shows only the vault picked in the web app.
export default async function TaskPage({ params, searchParams }: { params: Promise<{ itemId: string }>; searchParams: Promise<{ v?: string }> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="Tasks" />;
  }

  const page = await loadItemPage(decodeURIComponent((await params).itemId));

  if (!page || page.detail.item.vault !== vault) {
    notFound();
  }

  const usage = await loadRunTotals(getUsageStore(), page.detail.runs);

  return (
    <div className="ui-views">
      <ItemView page={{ ...page, runningLabel: await runningLabelOf(page), usage }} chosen={(await searchParams).v} hrefs={taskHrefs} actions={ACTIONS} parts={{ ...PARTS, continueAction: <ContinueTask item={page.detail.item} />, watch: <RunWatch />, recordings: <TaskRecordings runs={await taskRunRecordings(page)} hrefs={taskHrefs} /> }} loadResult={loadResult} />
    </div>
  );
}

// The working agent's label, or null while no run works on the task.
async function runningLabelOf(page: ItemPage): Promise<string | null> {
  const running = page.detail.runs.find((run) => run.outcome === "running");

  return running ? loadAgentLabel(running.stage) : null;
}
