import { ACCEPTED_EXTENSIONS } from "@powerloom/attachments/src/limits";
import { NEW_TASK_VALUES, USER_TASK_TYPES, customTaskTypes, enabledRepos } from "@powerloom/core";
import { TaskForm } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { NewTaskFlowSelect } from "@/components/NewTaskFlowSelect";
import { NoVault } from "@/components/NoVault";
import { loadAgentPalette } from "@/lib/agents";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { listFlows } from "@/lib/flows";
import { flowsForNewTask, newTaskChoiceOf } from "@/lib/newTask";
import { createTaskAction, createTaskAndRunAction } from "./actions";

export const dynamic = "force-dynamic";

// Flow's New task (user decision 2026-11-09): the Flow select opens it for a flow (`?flow=<id>`) or for none. For a flow
// it is Management's New task page with the type fixed to the flow's first agent's and no schedule; Create makes the
// task and runs the flow for it. Without a flow every type Management offers is open and Create only makes the task.
export default async function NewFlowTaskPage({ searchParams }: { searchParams: Promise<{ flow?: string }> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New task" />;
  }

  const flowId = ((await searchParams).flow ?? "").trim();
  const flows = flowsForNewTask(await listFlows(vault));
  const choice = newTaskChoiceOf(flows, flowId);

  if (choice.kind === "missing") {
    notFound();
  }

  const [repos, palette] = await Promise.all([enabledRepos(getDb(), vault), loadAgentPalette()]);
  const custom = customTaskTypes(palette.agents);
  const flowType = choice.kind === "flow" ? choice.type : undefined;

  return (
    <div className="ui-views">
      <h1>New task</h1>
      <NewTaskFlowSelect flowId={flowId} flows={flows.map(({ id, name }) => ({ id, name }))} />
      <TaskForm
        key={flowId}
        action={choice.kind === "flow" ? createTaskAndRunAction.bind(null, choice.flowId) : createTaskAction}
        values={{ ...NEW_TASK_VALUES, type: flowType ?? NEW_TASK_VALUES.type }}
        types={flowType ? [flowType] : [...USER_TASK_TYPES, ...custom]}
        fixedType={flowType}
        customTypes={custom}
        repos={repos.map((row) => row.name)}
        accept={ACCEPTED_EXTENSIONS.join(",")}
        cancelHref={choice.kind === "flow" ? `/?flow=${encodeURIComponent(choice.flowId)}` : "/tasks"}
        showSchedule={false}
        showApproval={false}
        submitLabel={choice.kind === "flow" ? "Create and run" : "Create"}
      />
    </div>
  );
}
