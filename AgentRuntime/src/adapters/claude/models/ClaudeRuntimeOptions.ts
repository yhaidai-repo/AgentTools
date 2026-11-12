export interface ClaudeRuntimeOptions {
  /** True when the host deliberately sends Claude API calls through a proxy at ANTHROPIC_BASE_URL; runs then keep it. */
  apiProxied?: boolean;
  /** The runner's own shell may run the commands of a run with no shell host (default: AGENT_SHELL_LOCAL=1; for development and tests only). */
  shellLocal?: boolean;
}
