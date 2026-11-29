import type { EventBody } from "../EventSequence";

// The turns of a run's sub-agents, each against the same cap. A turn is counted by the provider's id of it, so the frames
// or calls one turn sends count once.
export class SubAgentTurns {
  private readonly turnIds = new Map<string, Set<string>>();

  constructor(readonly maxTurns: number) {}

  /** The turn's event; none for a turn already counted. */
  count(subAgentId: string, turnId: string): EventBody[] {
    const counted = this.turnIds.get(subAgentId) ?? new Set<string>();

    if (counted.has(turnId)) {
      return [];
    }

    this.turnIds.set(subAgentId, counted.add(turnId));

    return [{ type: "sub_agent_turn", subAgentId, turns: counted.size, maxTurns: this.maxTurns }];
  }

  turnsOf(subAgentId: string): number {
    return this.turnIds.get(subAgentId)?.size ?? 0;
  }

  isOverCap(subAgentId: string): boolean {
    return this.turnsOf(subAgentId) > this.maxTurns;
  }

  /** What a sub-agent over its cap reads in place of its tool's result. */
  get refusal(): string {
    return `This sub-agent has used its ${this.maxTurns} turns, so it can't call any more tools. End now: answer with what you have found or done, and say what is left unfinished.`;
  }
}
