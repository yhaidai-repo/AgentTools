import { runOwnerPrefix, stackOwner } from "../devHubTools";

const CHECKS_MARKER = "checks-";

/** The owner name of a review's check sandbox: the run's own prefix, then `checks-<run id>`, so it is not the run's own sandbox and is removed by the check phase itself. */
export function checksOwner(runId: number): string {
  return `${runOwnerPrefix()}${CHECKS_MARKER}${runId}`;
}

/** The owner name of the run a sandbox belongs to: a check sandbox belongs to its run, any other owner to itself. A live run keeps both. */
export function runOwnerOf(owner: string): string {
  const prefix = `${runOwnerPrefix()}${CHECKS_MARKER}`;

  return owner.startsWith(prefix) ? stackOwner(Number(owner.slice(prefix.length))) : owner;
}
