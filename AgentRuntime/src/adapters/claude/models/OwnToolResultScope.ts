// Where the Claude CLI saves the oversized tool results of one run: its config dir (CLAUDE_CONFIG_DIR) and the run's session id.
export interface OwnToolResultScope {
  configDir: string;
  sessionId: string;
}
