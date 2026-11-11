import { storedLoopsOf } from "./flowLoops";
import { roundTasksOf, type FlowTaskRow } from "./flowSteps";
import type { FlowDefinition } from "./models/FlowDefinition";
import type { FlowLoop } from "./models/FlowLoop";
import type { FlowLoopRounds } from "./models/FlowLoopRounds";
import type { FlowRoundTask } from "./models/FlowRoundTask";

// How far each loop of an execution has gone, from the node tasks the database holds (the backend's FlowLoopRounds): the round is
// the highest one any of the loop's nodes has a task for. A loop has ended once every one of its tasks is done: in its last round
// that is the limit ("limit-reached": the deciding agent could only hand on or stop), before it the agents stopped looping. A
// cancelled or failed task, or one still open, gives no stop reason.
export function flowLoopRoundsOf(executionId: string, definition: FlowDefinition, tasks: readonly FlowTaskRow[]): FlowLoopRounds[] {
  return storedLoopsOf(definition).map((loop) => roundsOf(loop, loop.nodes.flatMap((nodeId) => roundTasksOf(executionId, nodeId, tasks))));
}

function roundsOf(loop: FlowLoop, loopTasks: FlowRoundTask[]): FlowLoopRounds {
  const round = Math.max(0, ...loopTasks.map((entry) => entry.round));

  return { entry: loop.entry, nodes: loop.nodes, closingEdge: loop.closingEdge, round, max: loop.max, stopReason: stopReasonOf(loop, round, loopTasks) };
}

function stopReasonOf(loop: FlowLoop, round: number, loopTasks: FlowRoundTask[]): FlowLoopRounds["stopReason"] {
  if (loopTasks.length === 0 || loopTasks.some((entry) => entry.task.status !== "done")) {
    return null;
  }

  return round >= loop.max ? "limit-reached" : "exited";
}
