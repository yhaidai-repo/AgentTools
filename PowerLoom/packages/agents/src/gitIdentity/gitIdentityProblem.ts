// The words a run's error carries when no git identity could be found; the runner's end of the run recognises them.
export const MISSING_GIT_IDENTITY = "no git identity";

export function isMissingGitIdentity(error: string | null | undefined): boolean {
  return error?.includes(MISSING_GIT_IDENTITY) ?? false;
}
