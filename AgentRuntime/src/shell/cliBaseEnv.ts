// What any agent CLI the runner starts (Claude's, Codex's) needs of the runner's environment to start and reach the network,
// and nothing else: the runner's other variables (the database URL, the other services' tokens, every key and secret) stay
// behind. A CLI's own process memory is readable from its shell (`/proc/$PPID/environ`; only a sandbox closes that), so the
// less it holds the less there is to read.
export const CLI_BASE_VARIABLES: readonly string[] = [
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_[A-Z_]+", "TERM", "TZ", "TMPDIR", "TMP", "TEMP",
  // Windows: the system folders and the user's profile folders the CLI and its shell are found through.
  "SystemRoot", "windir", "ComSpec", "PATHEXT", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "ProgramData", "ProgramFiles.*", "ProgramW6432", "USERNAME", "USERDOMAIN", "COMPUTERNAME", "OS", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS",
  // The image's Node settings (the CLI is started by it) and the proxy and certificate settings of the network it is on.
  "NODE_OPTIONS", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR", "(?:HTTPS?|ALL|NO)_PROXY",
];

// What a process that downloads (npm, the GSD installer's `npx gsd-core`) needs of the network the runner is on: proxy, CA
// certificates, npm's cache and registry. Not npm's user config or any `_authToken`.
const NETWORK_VARIABLES: readonly string[] = ["(?:HTTPS?|ALL|NO)_PROXY", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR", "npm_config_(?:cache|registry|proxy|https_proxy|noproxy|cafile|strict_ssl)"];

/** The network settings of `parentEnv` alone. */
export function networkEnv(parentEnv: NodeJS.ProcessEnv): Record<string, string> {
  const wanted = new RegExp(`^(?:${NETWORK_VARIABLES.join("|")})$`, "i");

  return Object.fromEntries(Object.entries(parentEnv).filter((entry): entry is [string, string] => entry[1] !== undefined && wanted.test(entry[0])));
}

/** The variables of `parentEnv` a CLI needs, plus the extra names (patterns) the caller's CLI signs in or is configured with. */
export function cliBaseEnv(parentEnv: NodeJS.ProcessEnv, extraVariables: readonly string[] = []): Record<string, string> {
  const wanted = new RegExp(`^(?:${[...CLI_BASE_VARIABLES, ...extraVariables].join("|")})$`, "i");
  const entries = Object.entries(parentEnv).filter((entry): entry is [string, string] => entry[1] !== undefined && wanted.test(entry[0]));

  return Object.fromEntries(entries);
}
