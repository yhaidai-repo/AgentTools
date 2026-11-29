import { z } from "zod";
import type { Action } from "../models/Action";
import type { FlowExecutionDetail } from "../models/FlowExecutionDetail";
import { readFlowExecution } from "../flows";
import { readFlowExecutionRuns } from "../flowRuns";
import { flowExecutionIdInput } from "./flowInputs";
import { vaultInput } from "./inputs";

const input = z.object({
  id: flowExecutionIdInput,
  vault: vaultInput,
});

type GetFlowExecutionInput = z.infer<typeof input>;

// The execution page's reads: the execution with its steps, and the runs of its tasks with their results.
export const getFlowExecutionAction: Action<GetFlowExecutionInput, FlowExecutionDetail> = {
  name: "flow.execution",
  effect: "read",
  description: "Read one flow execution to follow it: the flow and its version, the target (PBI or task), status (running, done, failed, cancelled) and error, the definition it runs, the steps (per agent node: its task id, status, run count, latest run id, agent and kind; or pending / skipped, round for a node in a loop, and awaitsApproval with the review task it waits behind), loops (per loop of the definition: entry, nodes, closingEdge, the round reached (a pass through the loop, 1 to max), max (passes in total), and stopReason: `limit-reached` when the loop ended in its last round, `exited` when it ended earlier, null while it runs), runs (every agent run of the execution's tasks, oldest first: run id, agent, task id and title, node, outcome, error, times, result status and text, result items, outputs, estimate; a worker's agent session is a run too, with its parentRunId set to the run that asked, however many sessions deep, and it is listed and costed with that run's task) and currentRunIds (the runs in progress now). Tasks an agent created inside the execution show only in runs; task_list with executionId lists them all. Pass a run id to run_get or run_events.",
  input,
  async run(context, input) {
    const execution = await readFlowExecution(context.db, input.id, input.vault);

    if (!execution) {
      return { ok: false, error: `Execution ${input.id} isn't in vault ${input.vault} (flow_executions lists them).` };
    }

    const runs = await readFlowExecutionRuns(context.db, execution.id);

    return { ok: true, value: { ...execution, runs, currentRunIds: runningRunIds(runs) } };
  },
};

function runningRunIds(runs: { runId: number; outcome: string }[]): number[] {
  return runs.filter((run) => run.outcome === "running").map((run) => run.runId);
}
