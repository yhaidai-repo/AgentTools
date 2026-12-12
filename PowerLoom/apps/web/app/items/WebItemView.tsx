import { ACCEPT_ANY_FILE } from "@powerloom/attachments";
import { taskRunRecordings, type ItemPage } from "@powerloom/core";
import { ItemView, TaskRecordings, type ItemActions, type ItemParts } from "@powerloom/ui";
import { RunWatch } from "@/components/RunWatch";
import { getAgentConfig } from "@/lib/agentConfig";
import { loadRunTotals } from "@/lib/agentTotals";
import { loadResult } from "@/lib/resultContent";
import { taskHrefs } from "@/lib/taskHrefs";
import { saveBranch, saveRepos, saveSkills } from "../pbis/[adoId]/actions";
import { attachTaskFiles, closeItem, editTaskAction, saveAgentBudget, saveAgentOption, saveTaskNotes, setTaskPriority, submitFindingAction } from "./actions";
import { CancelTaskButton } from "./CancelTaskButton";
import { ContinueItem } from "./ContinueItem";
import { DeleteItemButton } from "./DeleteItemButton";
import { RerunTaskButton } from "./RerunTaskButton";
import { StopTaskButton } from "./StopTaskButton";

const ACTIONS: ItemActions = {
  close: closeItem,
  edit: editTaskAction,
  setPriority: setTaskPriority,
  saveNotes: saveTaskNotes,
  attach: attachTaskFiles,
  submitFinding: submitFindingAction,
  stepTargets: { saveRepos, saveSkills, saveBranch, saveAgentOption, saveAgentBudget },
};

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

// The working agent's label, or null while no run works on the task.
async function runningLabelOf(page: ItemPage): Promise<string | null> {
  const running = page.detail.runs.find((run) => run.outcome === "running");
  const agent = running ? await getAgentConfig().get(running.stage) : null;

  return agent?.label ?? null;
}
