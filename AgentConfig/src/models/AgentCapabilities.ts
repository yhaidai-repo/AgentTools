export interface AgentCapabilities {
  /** Web search and fetch, mapped by the runtime adapter to its provider's own tools. */
  webAccess: boolean;
  /** Per declared integration (integrationSpecs): whether the host gives the agent its tools. */
  integrations: Record<string, boolean>;
  /** Per granted user action (actionGrantKey): the declaration a person granted. The grant counts only while the action still declares it. */
  actionGrants?: Record<string, string>;
  /** The Chat (MCP) agent's Other vaults for chats setting (Configuration → Agents): per vault, the other vaults a chat
   *  session opened in it may also use. A chat always uses its own vault; a vault left out may use no other. */
  vaultAccess?: Record<string, string[]>;
  /** The runtime's built-in tools in the run's own worktree (AgentRuntime's grants of the same names). Set by the host's
   *  defaults, not the UI, and given only to a run that has a worktree of its own. */
  readCode?: boolean;
  editCode?: boolean;
  shell?: boolean;
  subAgents?: boolean;
}
