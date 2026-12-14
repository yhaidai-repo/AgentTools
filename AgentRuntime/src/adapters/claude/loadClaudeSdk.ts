export type ClaudeAgentSdk = typeof import("@anthropic-ai/claude-agent-sdk");

let library: Promise<ClaudeAgentSdk> | undefined;

/** The Agent SDK, loaded on first use: a host that only reads names from this package never runs Claude. */
export function loadClaudeSdk(): Promise<ClaudeAgentSdk> {
  library ??= import("@anthropic-ai/claude-agent-sdk");

  return library;
}
