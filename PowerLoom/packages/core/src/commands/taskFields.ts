import { z } from "zod";
import { USER_TASK_TYPES } from "../agentStages";
import { demonstrationInput } from "../demonstrations/taskInput";

// What a new task and a schedule by task type share (the Tasks page's form), described once for both commands.
export const taskFields = {
  type: z.string().trim().min(1).describe(`The task type: ${USER_TASK_TYPES.join(", ")}, or a type an agent made on the Agents page handles (agent_list)`),
  title: z.string().trim().min(1).max(120).describe("What the agent should do, in one line"),
  description: z.string().trim().min(1).describe("What to do: one short instruction (a PBI's acceptance criteria are the only ones; a task has none)"),
  pbi: z.string().trim().min(1).nullable().default(null).describe("The PBI (id or ADO link), when there is one; planning, refinement, research, test and custom types work on the task and read repos without one"),
  repos: z.array(z.string().trim().min(1)).default([]).describe("Repos to read when there is no PBI (list_repos)"),
  demonstration: demonstrationInput.nullable().default(null).describe("Type demonstration only, and required for it unless the description already has a demonstration input block: the app the guide shows (local DevHub stack or remote URL), who it is for and what the agent may do there. The flows to show go in the description"),
};
