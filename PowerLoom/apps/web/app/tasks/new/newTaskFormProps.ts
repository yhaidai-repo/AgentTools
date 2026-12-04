import { ACCEPT_ANY_FILE } from "@powerloom/attachments";
import { NEW_TASK_VALUES, defaultRepoChoice, enabledRepos, pcCheckoutChoicesWithWorktrees, readScheduleZone } from "@powerloom/core";
import type { TaskFormProps } from "@powerloom/ui";
import { getAgentConfig } from "@/lib/agentConfig";
import { getDb } from "@/lib/db";
import { newTaskModelPicker } from "@/lib/newTaskModels";
import { loadCustomTaskTypes, userTaskTypes } from "@/lib/taskTypes";
import { loadTestSuiteChoices } from "@/lib/vaultTestSuites";
import { searchParentPbisAction } from "../../pbis/actions";
import { saveTaskAction } from "./actions";

// What Management passes to the task form: on its New task page, and on New item when Task is chosen.
export async function newTaskFormProps(vault: string): Promise<TaskFormProps> {
  const rows = await enabledRepos(getDb(), vault);
  const repos = rows.map((row) => row.name);

  return {
    action: saveTaskAction,
    values: { ...NEW_TASK_VALUES, repos: defaultRepoChoice(repos) },
    scheduleZone: await readScheduleZone(getDb(), vault),
    types: await userTaskTypes(),
    customTypes: await loadCustomTaskTypes(),
    repos,
    pcCheckouts: await pcCheckoutChoicesWithWorktrees(rows, process.env.REPOS_ROOT, process.env.REPOS_MOUNT),
    suites: await loadTestSuiteChoices(vault, repos),
    accept: ACCEPT_ANY_FILE,
    cancelHref: "/tasks",
    searchPbi: searchParentPbisAction,
    models: newTaskModelPicker(await getAgentConfig().list()),
  };
}
