import type { FlowLoopRounds } from "@powerloom/core/src/models/FlowLoopRounds";
import type { SavedDefinition } from "@/models/FlowDefinition";
import type { LoopFact } from "@/models/LoopFact";

const ENDED_WORDS: Record<NonNullable<FlowLoopRounds["stopReason"]>, string> = {
  "limit-reached": "loop limit reached",
  exited: "exited",
};

/**
 * What an execution says about its loops: "round n of N" (n is the pass the loop has reached, N its maximum passes), and the stop
 * reason once it ended. A loop whose first task doesn't exist yet says nothing. `agentOf` names a loop's entry card by its agent,
 * for a flow with more than one loop.
 */
export function loopFactsOf(loops: readonly FlowLoopRounds[], agentOf: (nodeId: string) => string): LoopFact[] {
  return loops.filter((loop) => loop.round > 0).map((loop) => ({
    key: loop.entry,
    name: loops.length > 1 ? agentOf(loop.entry) : null,
    text: `round ${loop.round} of ${loop.max}`,
    ended: loop.stopReason === null ? null : ENDED_WORDS[loop.stopReason],
    title: titleOf(loop),
  }));
}

/** A node's agent by name: what `loopFactsOf` calls a loop by. */
export function loopAgentOf(definition: SavedDefinition, labels: ReadonlyMap<string, string>): (nodeId: string) => string {
  return (nodeId) => {
    const agent = definition.nodes.find((node) => node.id === nodeId)?.agent ?? nodeId;

    return labels.get(agent) ?? agent;
  };
}

function titleOf(loop: FlowLoopRounds): string {
  const passes = `Loop: pass ${loop.round} of at most ${loop.max}`;

  if (loop.stopReason === "limit-reached") {
    return `${passes}. The last pass ended, so the agent closing the loop could only hand on or stop.`;
  }

  return loop.stopReason === "exited" ? `${passes}. The agents stopped looping before the limit.` : passes;
}
