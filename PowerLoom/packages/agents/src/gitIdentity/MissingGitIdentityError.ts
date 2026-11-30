import { MISSING_GIT_IDENTITY } from "./gitIdentityProblem";

// A coding run commits as the user, never as an identity of its own; with none to use the run doesn't start.
export class MissingGitIdentityError extends Error {
  constructor(repo: string) {
    super(`${MISSING_GIT_IDENTITY} for ${repo}: set user.name and user.email in the repository or in your global git config (the file mounted into the agent-runner, GITCONFIG_PATH), then Continue the task.`);
    this.name = "MissingGitIdentityError";
  }
}
