/** Who an agent run's calls act as. */
export function runActorOf(agentId: string): string {
  return `agent:${agentId}`;
}
