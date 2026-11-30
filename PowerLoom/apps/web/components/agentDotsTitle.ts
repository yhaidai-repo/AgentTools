// The tooltip of a row of agent dots: the agents that have it, then the ones that only used it.
export function agentDotsTitle(agents: string[], unlisted: string[]): string {
  const parts = [agents.join(", "), unlisted.length > 0 ? `${unlisted.join(", ")} (loaded it, not listed)` : ""];

  return parts.filter((part) => part !== "").join("; ");
}
