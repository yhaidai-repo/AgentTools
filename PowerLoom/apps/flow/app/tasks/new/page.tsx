import { ACCEPT_ANY_FILE } from "@powerloom/attachments/src/limits";
import { NEW_TASK_VALUES, USER_TASK_TYPES, agentModelByType, customTaskTypes, enabledRepos, modelPickerOf } from "@powerloom/core";
import { NewPbiForm, TaskForm, appHref } from "@powerloom/ui";
import { notFound } from "next/navigation";
import { NewItemChoice } from "@/components/NewItemChoice";
import { NewTaskFlowSelect } from "@/components/NewTaskFlowSelect";
import { NoVault } from "@/components/NoVault";
import { loadAgentPalette } from "@/lib/agents";
import { configUrl } from "@/lib/configUrl";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";
import { listFlows } from "@/lib/flows";
import { flowAgentOf, flowsForNewTask, newTaskChoiceOf } from "@/lib/newTask";
import { createTaskServerAction, createTaskAndRunAction } from "./actions";
import { createPbiServerAction } from "./pbiActions";

export const dynamic = "force-dynamic";

type NewItemParams = { flow?: string; item?: string };

// Flow's New item (plan AB): first a task or a PBI. A PBI is PowerLoom's own work item: title, description, acceptance criteria,
// a parent of any depth and files. A task is Flow's New task (user decision 2026-11-09): the Flow select opens it for a flow
// (`?flow=<id>`) or for none. For a flow it is Management's New task page with the type fixed to the flow's first agent's and
// no schedule; Create makes the task and runs the flow for it. Without a flow every type Management offers is open and Create
// only makes the task.
export default async function NewItemPage({ searchParams }: { searchParams: Promise<NewItemParams> }) {
  const vault = await currentVault();

  if (!vault) {
    return <NoVault title="New item" />;
  }

  const { flow, item } = await searchParams;
  const flowId = (flow ?? "").trim();
  const isPbi = item === "pbi";

  return (
    <div className="ui-views">
      <h1>New item</h1>
      <NewItemChoice isPbi={isPbi} flowId={flowId} />
      {isPbi ? <NewPbi vault={vault} /> : <NewTask vault={vault} flowId={flowId} />}
    </div>
  );
}

function NewPbi({ vault }: { vault: string }) {
  return <NewPbiForm action={createPbiServerAction} accept={ACCEPT_ANY_FILE} cancelHref="/tasks" withParent note={<>Creates a PowerLoom PBI in <b>{vault}</b></>} />;
}

async function NewTask({ vault, flowId }: { vault: string; flowId: string }) {
  const flows = flowsForNewTask(await listFlows(vault));
  const choice = newTaskChoiceOf(flows, flowId);

  if (choice.kind === "missing") {
    notFound();
  }

  const [repos, palette] = await Promise.all([enabledRepos(getDb(), vault), loadAgentPalette()]);
  const custom = customTaskTypes(palette.agents);
  const flowType = choice.kind === "flow" ? choice.type : undefined;
  const flowAgent = flowAgentOf(flows, choice);
  const models = modelPickerOf(agentModelByType(palette.agents, palette.agentModels, flowAgent));

  return (
    <>
      <NewTaskFlowSelect flowId={flowId} flows={flows.map(({ id, name }) => ({ id, name }))} />
      <TaskForm
        key={flowId}
        action={choice.kind === "flow" ? createTaskAndRunAction.bind(null, choice.flowId) : createTaskServerAction}
        values={{ ...NEW_TASK_VALUES, type: flowType ?? NEW_TASK_VALUES.type }}
        types={flowType ? [flowType] : [...USER_TASK_TYPES, ...custom]}
        fixedType={flowType}
        customTypes={custom}
        repos={repos.map((row) => row.name)}
        settingsHref={appHref("config", configUrl(), "/repos")}
        accept={ACCEPT_ANY_FILE}
        cancelHref={choice.kind === "flow" ? `/?flow=${encodeURIComponent(choice.flowId)}` : "/tasks"}
        showSchedule={false}
        showApproval={false}
        models={models}
        submitLabel={choice.kind === "flow" ? "Create and run" : "Create"}
      />
    </>
  );
}
