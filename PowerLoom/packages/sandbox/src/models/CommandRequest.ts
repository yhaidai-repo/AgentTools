export interface CommandRequest {
  command: string;
  /** Under the workspace (or the run's worktree); the workspace itself when left out. */
  cwd?: string;
  timeoutMs: number;
  /** Names the call so that cancelCommand can stop it; letters, digits, `_` and `-`, up to 64. */
  callId?: string;
  /** Variables for this call only: GIT_AUTHOR_* / GIT_COMMITTER_* and GSD_*; the service refuses any other name. */
  env?: Record<string, string>;
  /** A command of the runner's own (a bundle, a look for nested folders, an inspect): it runs in a shell that reads no profile, `bash --noprofile --norc -c`, instead of
   *  the login shell the agent's commands run in. The agent writes its profile (`~/.bash_profile`, in the sandbox's tmpfs home), which could answer for the runner's
   *  command. The agent's own tools never set it. */
  plain?: boolean;
}
