import type { AgentDefinition } from "@agenttools/config";

/** The Chat agent as stored, with the given vaultAccess; for the tests of the other-vaults setting. */
export function chatAgent(vaultAccess?: Record<string, string[]>): AgentDefinition {
  return {
    id: "chat", label: "Chat (MCP)", description: "", enabled: true, schedule: null,
    model: { provider: "claude", model: "sonnet" }, limits: { maxTurns: 10, timeoutMinutes: 1 }, budgets: { perRunUsd: 1, dailyUsd: 1 },
    capabilities: { webAccess: false, integrations: { github: true }, ...(vaultAccess ? { vaultAccess } : {}) },
    skills: ["a-skill"], options: {}, canAssign: [], handles: [], waitFor: [], optionSpecs: [], integrationSpecs: [],
  };
}
