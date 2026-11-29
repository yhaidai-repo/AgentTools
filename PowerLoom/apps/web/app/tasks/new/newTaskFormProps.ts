import { ACCEPT_ANY_FILE } from "@powerloom/attachments";
import { NEW_TASK_VALUES, enabledRepos } from "@powerloom/core";
import type { TaskFormProps } from "@powerloom/ui";
import { getAgentConfig } from "@/lib/agentConfig";
import { getDb } from "@/lib/db";
import { newTaskModelPicker } from "@/lib/newTaskModels";
import { loadCustomTaskTypes, userTaskTypes } from "@/lib/taskTypes";
import { saveTaskAction } from "./actions";

// What Management passes to the task form: on its New task page, and on New PBI when Task is chosen.
export async function newTaskFormProps(vault: string): Promise<TaskFormProps> {
  const repos = (await enabledRepos(getDb(), vault)).map((row) => row.name);

  return {
    action: saveTaskAction,
    values: NEW_TASK_VALUES,
    types: await userTaskTypes(),
    customTypes: await loadCustomTaskTypes(),
    repos,
    accept: ACCEPT_ANY_FILE,
    cancelHref: "/tasks",
    showSchedule: true,
    models: newTaskModelPicker(await getAgentConfig().list()),
  };
}
