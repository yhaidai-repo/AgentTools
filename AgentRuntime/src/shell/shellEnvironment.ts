import { gitShellConfig } from "./gitShellConfig";

// What a shell command needs from the runner's own environment, and nothing else: no connection string, token, API key or
// other secret of the runner can be in this list. PATH is not here: the caller passes the runner's own (withShellEnvironment).
const RUNNER_VARIABLES = /^(?:NODE_OPTIONS|LANG|LC_[A-Z]+|TERM|TZ|SystemRoot|windir|ComSpec|PATHEXT)$/;
// The run's own variables (WorkspaceResolver): the commit identity, and GSD's.
const RUN_VARIABLES = /^(?:GIT_(?:AUTHOR|COMMITTER)_(?:NAME|EMAIL|DATE)|GSD_[A-Z_]+)$/;
const DEFAULT_TERM = "dumb";

/** The complete environment of one shell command of a run. `home` is the run's own temp folder, so nothing is read from
 *  or written to the runner's home. */
export function shellEnvironment(runnerEnv: NodeJS.ProcessEnv, runEnv: Record<string, string>, home: string, temp: string): Record<string, string> {
  return {
    ...pick(runnerEnv, RUNNER_VARIABLES),
    TERM: runnerEnv.TERM ?? DEFAULT_TERM,
    HOME: home,
    USERPROFILE: home,
    TMPDIR: temp,
    TMP: temp,
    TEMP: temp,
    ...pick(runEnv, RUN_VARIABLES),
    GIT_TERMINAL_PROMPT: "0",
    ...gitShellConfig(),
  };
}

function pick(source: Record<string, string | undefined>, allowed: RegExp): Record<string, string> {
  const entries = Object.entries(source).filter((entry): entry is [string, string] => entry[1] !== undefined && allowed.test(entry[0]));

  return Object.fromEntries(entries);
}
