import { z } from "zod";
import type { Action } from "../models/Action";
import type { Flow } from "../models/Flow";
import { readFlows } from "../flows";
import { vaultInput } from "./inputs";

const input = z.object({ vault: vaultInput });

export const listFlowsAction: Action<{ vault: string }, Flow[]> = {
  name: "flow.list",
  effect: "read",
  description: "List a vault's flows as the Flow app shows them: id, name, version, the sync event that starts it (`trigger`, null = by hand only; with `triggerFilter` for mail.new and `schedule` for schedule), the agent nodes and the calls of each (an edge is a required call, the agent must hand off to it, or an optional call, the agent may create that task), last changed first. Pass an id to flow_get for one, or as flowId to flow_executions, task_list or run_list for its work.",
  input,
  async run(context, input) {
    return { ok: true, value: await readFlows(context.db, input.vault) };
  },
};
