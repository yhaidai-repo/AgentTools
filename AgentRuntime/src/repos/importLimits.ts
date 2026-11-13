import type { ImportLimits } from "../models/ImportLimits";
import { ObjectTally } from "./ObjectTally";

export const IMPORT_LIMITS: ImportLimits = { objects: 200_000, bytes: 1024 * 1024 * 1024 };
const TIMEOUT_MS = 10 * 60_000;

/** Throws when the objects of `base..tip` in the clone are more than `limits.objects`, add up to more than `limits.bytes` unpacked, or are not all
 *  there. The list of objects goes through `cat-file --batch-check` and is only counted, never held, so the answer costs no memory of its own. */
export function requireWithinLimits(commonDir: string, base: string, tip: string, limits: ImportLimits = IMPORT_LIMITS): Promise<void> {
  return new Promise((resolve, reject) => {
    const tally = new ObjectTally(commonDir, base, tip, limits);
    const timer = setTimeout(() => tally.stop(new Error("Counting the run's new objects took too long: the branch is not taken.")), TIMEOUT_MS);

    tally.done.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
