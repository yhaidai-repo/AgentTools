import type { ClaudeSdk } from "./ClaudeSdk";

export interface ClaudeRuntimeOptions {
  /** True when the host deliberately sends Claude API calls through a proxy at ANTHROPIC_BASE_URL; runs then keep it. */
  apiProxied?: boolean;
  /** The installed Agent SDK by default. */
  sdk?: ClaudeSdk;
}
