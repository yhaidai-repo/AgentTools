import { z } from "zod";
import type { Action } from "../models/Action";
import type { Flow } from "../models/Flow";
import { readFlow } from "../flows";
import { flowIdInput } from "./flowInputs";
import { vaultInput } from "./inputs";

const input = z.object({ id: flowIdInput, vault: vaultInput });

type GetFlowInput = z.infer<typeof input>;

export const getFlowAction: Action<GetFlowInput, Flow> = {
  name: "flow.get",
  effect: "read",
  description: "Read one flow by its id: name, version, the sync event that starts it (`trigger`, null = by hand only; for `mail.new` also its `triggerFilter`: mailbox, sender, subject and DMARC; for `schedule` also its `schedule`: the cron and the IANA time zone it is read in) and the definition. A flow is agent nodes (agent, task kind, title) and the calls between them, with no trigger node: a required edge means the source agent must hand off to the target node, an optional edge that it may create that task. A node nothing leads into starts with the execution. `loops` lists the closed circles of calls with their `max` rounds (passes through the loop in total: 3 means at most 3 runs of the loop, 2 hand-backs). That is a fixed flow (`definition.kind` fixed or absent). In an orchestrated flow (`definition.kind` orchestrated) only the entry node (`entry: true`, the Coordinator) starts and the edges are the nodes it may call (every node connected to it, directly or through worker edges; the edges give the order the work is meant to go in, not a limit): it chooses per call between a live agent session and a task, as often as the work needs within its run limits and budgets (`maxCalls` and `mode` on an edge are ignored). `approval` (ask or auto) is the flow's own mode for every execution, by hand or by a trigger; in an orchestrated flow it alone decides whether calls to workers need a person's approval (ask) or none (auto).",
  input,
  async run(context, input) {
    const flow = await readFlow(context.db, input.id, input.vault);

    return flow ? { ok: true, value: flow } : { ok: false, error: `Flow ${input.id} isn't in vault ${input.vault} (flow_list names them).` };
  },
};
