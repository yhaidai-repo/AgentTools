import { RunImportRefusedError } from "../models/RunImportRefusedError";

const GIT_SAID_NO = /: exit code 1: ([\s\S]*)$/;

/** The error for a yes-or-no question git answered with no. `git bundle verify` and `git merge-base --is-ancestor` exit with code 1 for no: that is a verification
 *  failure the same bundle would give again, and it is a refusal. Anything else (exit 128 for a lock, a missing object store or a bad repository, a spawn error,
 *  EAGAIN, a timeout) is a failure of the machinery that a later try may not have, and stays the error it was, to be retried. */
export function refusedWhenGitSaidNo(error: unknown, reason: string): Error {
  const message = error instanceof Error ? error.message : String(error);
  const said = GIT_SAID_NO.exec(message);

  if (said === null) {
    return error instanceof Error ? error : new Error(message);
  }

  const detail = said[1].trim().slice(0, 300);

  return new RunImportRefusedError(detail === "" ? reason : `${reason}: ${detail}`, { cause: error });
}
