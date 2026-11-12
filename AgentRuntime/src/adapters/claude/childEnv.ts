import { cliBaseEnv } from "../../shell/cliBaseEnv";

// Only what the Claude CLI needs to start, sign in and reach the API reaches it (cliBaseEnv, plus its sign-in): the runner's
// other variables stay behind.
// Started from a Claude Code session (a local run), the child CLI inherited that session's variables, skipped its own login
// and talked to the session's endpoint (spike 2026-10-28), so none of that session's CLAUDE_CODE_* variables is passed on.
// Sign-in: the OAuth token the host saved, an API key if the host signs in with one, and the folder of Claude's own state.
// `CLAUDE_CODE_GIT_BASH_PATH` is where the CLI finds Git Bash on Windows.
const SIGN_IN_VARIABLES = ["CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "CLAUDE_CONFIG_DIR", "CLAUDE_CODE_GIT_BASH_PATH"];
// Dropped by default because a parent Claude Code session sets it to its own local endpoint, which serves that session
// and not the child's token; a host that proxies the API on purpose keeps it (ClaudeRuntimeOptions.apiProxied).
const API_BASE_URL_VARIABLE = "ANTHROPIC_BASE_URL";

export function childEnv(parentEnv: NodeJS.ProcessEnv, clientApp: string, apiProxied: boolean): Record<string, string | undefined> {
  const proxied = apiProxied && parentEnv[API_BASE_URL_VARIABLE] ? { [API_BASE_URL_VARIABLE]: parentEnv[API_BASE_URL_VARIABLE] } : {};

  return { ...cliBaseEnv(parentEnv, SIGN_IN_VARIABLES), ...proxied, CLAUDE_AGENT_SDK_CLIENT_APP: clientApp };
}
