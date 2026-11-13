import { CREATABLE_TASK_TYPES, USER_TASK_TYPES, actionKindsWith, customTaskTypes, withMissingTypes } from "@powerloom/core";
import type { TaskTypeChoices } from "@/models/TaskTypeChoices";
import { getAgentConfig } from "./agentConfig";

// The task types the pages offer: the built-in ones plus every custom type an agent handles (user decision 2026-10-24). An
// agent takes the actions (plan AB) and the custom types.
export async function taskTypeChoices(): Promise<TaskTypeChoices> {
  const custom = await loadCustomTaskTypes();

  return { agent: actionKindsWith(custom), creatable: [...CREATABLE_TASK_TYPES, ...custom] };
}

// What the user may create on the Tasks page and schedule.
export async function userTaskTypes(): Promise<string[]> {
  return [...USER_TASK_TYPES, ...(await loadCustomTaskTypes())];
}

// A schedule keeps its own type even when a person can't pick it (the vault review's schedule the system creates).
export async function scheduleTaskTypes(scheduleType: string | null): Promise<string[]> {
  return withMissingTypes(await userTaskTypes(), scheduleType ? [scheduleType] : []);
}

export async function loadCustomTaskTypes(): Promise<string[]> {
  return customTaskTypes(await getAgentConfig().list());
}
