// The turns of a run's sub-agents, from each one's latest count.
export class SubAgentTurnTotals {
  private readonly latest = new Map<string, number>();

  record(subAgentId: string, turns: number): void {
    this.latest.set(subAgentId, turns);
  }

  /** All sub-agents' turns together. */
  get turns(): number {
    return [...this.latest.values()].reduce((total, turns) => total + turns, 0);
  }

  get subAgents(): number {
    return this.latest.size;
  }
}
