import type { RestoreResult } from "@powerloom/sandbox";

/** One result for restores of several targets of a repo: it worked when each did, with every step and note, and the shared packages folder. */
export function mergedRestore(results: RestoreResult[]): RestoreResult {
  return {
    ok: results.every((result) => result.ok),
    steps: results.flatMap((result) => result.steps),
    skipped: results.flatMap((result) => result.skipped),
    packagesPath: results[0].packagesPath,
  };
}
