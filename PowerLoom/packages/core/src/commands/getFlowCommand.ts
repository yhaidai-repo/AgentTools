import { z } from "zod";
import type { Command } from "../models/Command";
import type { Flow } from "../models/Flow";
import { readFlow } from "../flows";
import { flowIdInput } from "./flowInputs";
import { vaultInput } from "./inputs";

const input = z.object({ id: flowIdInput, vault: vaultInput });

type GetFlowInput = z.infer<typeof input>;

export const getFlowCommand: Command<GetFlowInput, Flow> = {
  name: "flow.get",
  effect: "read",
  description: "Read one flow by its id: name, version, the sync event that starts it (`trigger`, null = by hand only) and the definition. A flow is agent nodes (agent, task kind, title) and the calls between them, with no trigger node: a required edge means the source agent must hand off to the target node, an optional edge that it may create that task. A node nothing leads into starts with the execution. `loops` lists the closed circles of calls with their `max` rounds (passes through the loop in total: 3 means at most 3 runs of the loop, 2 hand-backs). That is a fixed flow (`definition.kind` fixed or absent). In an orchestrated flow (`definition.kind` orchestrated) only the entry node (`entry: true`, the Coordinator) starts and the edges are the workers it may call, not an order, each with `maxCalls` (messages per Coordinator run in live mode, follow-ups included; tasks per flow execution in task mode; 5 when absent) and `mode` (live, a live agent session, when absent, or task). `approval` (ask or auto) is the flow's own mode for every execution, by hand or by a trigger; in an orchestrated flow it alone decides whether calls to workers need a person's approval (ask) or none (auto).  `description` is its one-line purpose, when it has one.",
  input,
  async run(context, input) {
    const flow = await readFlow(context.db, input.id, input.vault);

    return flow ? { ok: true, value: flow } : { ok: false, error: `Flow ${input.id} isn't in vault ${input.vault} (flow_list names them).` };
  },
};
