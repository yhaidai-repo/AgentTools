import { ACCEPT_ANY_FILE } from "@powerloom/attachments";
import type { ItemPage, TaskRunRecordings } from "@powerloom/core";
import { ItemView, TaskRecordings, type ItemActions, type ItemParts } from "@powerloom/ui";
import { RunWatch } from "@/components/RunWatch";
import { getAgentConfig } from "@/lib/agentConfig";
import { loadRunTotals } from "@/lib/agentTotals";
import { loadResult } from "@/lib/resultContent";
import { listRunRecordings } from "@/lib/runRecordings";
import { taskHrefs } from "@/lib/taskHrefs";
import { attachTaskFiles, closeItem, editTaskAction, saveTaskNotes, setTaskPriority, submitFindingAction } from "./actions";
import { CancelTaskButton } from "./CancelTaskButton";
import { ContinueItem } from "./ContinueItem";
import { DeleteItemButton } from "./DeleteItemButton";
import { RerunTaskButton } from "./RerunTaskButton";
import { StopTaskButton } from "./StopTaskButton";

// The task kinds whose agents record the browser (autotest, demonstration); the page reads the volume only for them.
const RECORDING_KINDS = new Set(["test", "demonstration"]);

const ACTIONS: ItemActions = { close: closeItem, edit: editTaskAction, setPriority: setTaskPriority, saveNotes: saveTaskNotes, attach: attachTaskFiles, submitFinding: submitFindingAction };

// One item's page in the web app: the shared view with this app's actions, buttons and links, its chat launcher and the
// watcher that refreshes the page once when a run starts or ends.
export async function WebItemView({ page, chosen }: { page: ItemPage; chosen: string | undefined }) {
  const parts: ItemParts = {
    RerunButton: RerunTaskButton,
    StopButton: StopTaskButton,
    CancelButton: CancelTaskButton,
    DeleteButton: DeleteItemButton,
    accept: ACCEPT_ANY_FILE,
    continueAction: <ContinueItem item={page.detail.item} />,
    watch: <RunWatch />,
    recordings: <TaskRecordings runs={await taskRunRecordings(page)} hrefs={taskHrefs} />,
  };

  const usage = await loadRunTotals(page.detail.runs);

  return <ItemView page={{ ...page, runningLabel: await runningLabelOf(page), usage }} chosen={chosen} hrefs={taskHrefs} actions={ACTIONS} parts={parts} loadResult={loadResult} />;
}

// The browser recordings each run of the task left in the recordings volume.
async function taskRunRecordings(page: ItemPage): Promise<TaskRunRecordings[]> {
  if (!RECORDING_KINDS.has(page.detail.item.kind)) {
    return [];
  }

  return Promise.all(page.detail.runs.map(async (run) => ({ runId: run.id, recordings: await listRunRecordings(run.id) })));
}

// The working agent's label, or null while no run works on the task.
async function runningLabelOf(page: ItemPage): Promise<string | null> {
  const running = page.detail.runs.find((run) => run.outcome === "running");
  const agent = running ? await getAgentConfig().get(running.stage) : null;

  return agent?.label ?? null;
}
