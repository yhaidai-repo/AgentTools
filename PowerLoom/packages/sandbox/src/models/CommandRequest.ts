export interface CommandRequest {
  command: string;
  /** Under the workspace (or the run's worktree); the workspace itself when left out. */
  cwd?: string;
  timeoutMs: number;
  /** Names the call so that cancelCommand can stop it; letters, digits, `_` and `-`, up to 64. */
  callId?: string;
  /** Variables for this call only: GIT_AUTHOR_* / GIT_COMMITTER_* and GSD_*; the service refuses any other name. */
  env?: Record<string, string>;
}
