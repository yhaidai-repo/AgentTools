import { ACCEPT_ANY_FILE } from "@powerloom/attachments/src/limits";
import { NEW_TASK_VALUES, USER_TASK_TYPES, agentModelByType, customTaskTypes, enabledRepos, modelPickerOf, pcCheckoutChoices } from "@powerloom/core";
import { appHref } from "@powerloom/ui";
import { loadAgentPalette } from "@/lib/agents";
import { configUrl } from "@/lib/configUrl";
import { getDb } from "@/lib/db";
import { listFlows } from "@/lib/flows";
import { flowAgentOf, flowsForNewTask, newTaskChoiceOf } from "@/lib/newTask";
import type { NewTaskSetup } from "@/models/NewTaskSetup";
import { createTaskServerAction, createTaskAndRunAction } from "./actions";
import { searchParentPbisAction } from "./pbiActions";

// What Flow passes to the task form that New item's Task pill opens. For a flow the type is
// fixed to the flow's first agent's and Create runs the flow; without one every type is open.
export async function newTaskSetup(vault: string, flowId: string): Promise<NewTaskSetup> {
  const flows = flowsForNewTask(await listFlows(vault));
  const choice = newTaskChoiceOf(flows, flowId);
  const [repos, palette] = await Promise.all([enabledRepos(getDb(), vault), loadAgentPalette()]);
  const custom = customTaskTypes(palette.agents);
  const flowType = choice.kind === "flow" ? choice.type : undefined;
  const flowAgent = flowAgentOf(flows, choice);
  const flowName = flows.find((flow) => flow.id === flowId)?.name;

  return {
    choice,
    flows: flows.map(({ id, name }) => ({ id, name })),
    form: {
      action: choice.kind === "flow" ? createTaskAndRunAction.bind(null, choice.flowId) : createTaskServerAction,
      values: { ...NEW_TASK_VALUES, type: flowType ?? NEW_TASK_VALUES.type },
      types: flowType ? [flowType] : [...USER_TASK_TYPES, ...custom],
      fixedType: flowType,
      customTypes: custom,
      repos: repos.map((row) => row.name),
      pcCheckouts: pcCheckoutChoices(repos, process.env.REPOS_ROOT),
      settingsHref: appHref("config", configUrl(), "/repos"),
      accept: ACCEPT_ANY_FILE,
      cancelHref: choice.kind === "flow" ? `/?flow=${encodeURIComponent(choice.flowId)}` : "/tasks",
      searchPbi: searchParentPbisAction,
      flow: choice.kind === "flow" && flowName ? { name: flowName, scheduleHref: `/?flow=${encodeURIComponent(choice.flowId)}` } : undefined,
      models: modelPickerOf(agentModelByType(palette.agents, palette.agentModels, flowAgent)),
    },
  };
}
