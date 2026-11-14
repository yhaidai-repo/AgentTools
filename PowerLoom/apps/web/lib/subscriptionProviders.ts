import type { AgentDefinition } from "@agenttools/config";
import type { SubscriptionStatus } from "@agenttools/usage";

// The limit cards show only the providers selected on the enabled agents (user decision 2026-11-14): an old reading of a
// provider no enabled agent runs on stays out of sight. Chats run in the desktop app, not on PowerLoom's provider.

export function providersInUse(agents: Pick<AgentDefinition, "enabled" | "model">[]): Set<string> {
  return new Set(agents.filter((agent) => agent.enabled).map((agent) => agent.model.provider));
}

export function statusesInUse(statuses: SubscriptionStatus[], providers: ReadonlySet<string>): SubscriptionStatus[] {
  return statuses.filter((status) => providers.has(status.provider));
}
