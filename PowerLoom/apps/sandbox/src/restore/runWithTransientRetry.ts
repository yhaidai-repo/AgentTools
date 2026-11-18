import type { RestoreStepResult } from "@powerloom/sandbox";
import { isTransientNetworkFailure } from "./transientNetworkFailure";

const BACKOFF_MS = [3_000, 10_000];

export interface RetryOptions {
  /** Waits before the 2nd, 3rd... try; the number of entries is the number of retries. */
  backoffMs?: number[];
  /** False when the restore has no time left for another try. */
  hasTimeFor?: (waitMs: number) => boolean;
  sleep?: (ms: number) => Promise<void>;
}

/** Runs a step again, after a wait, while it fails on a dropped connection or TLS handshake and only then; the answer says how many retries it took. */
export async function runWithTransientRetry(run: () => Promise<RestoreStepResult>, options: RetryOptions = {}): Promise<RestoreStepResult> {
  const backoff = options.backoffMs ?? BACKOFF_MS;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let result = await run();
  let retries = 0;

  while (retries < backoff.length && isRetryable(result) && (options.hasTimeFor?.(backoff[retries]) ?? true)) {
    await sleep(backoff[retries]);
    retries++;
    result = await run();
  }

  return retries === 0 ? result : { ...result, output: `${retryNote(retries, result)}\n${result.output}` };
}

function isRetryable(result: RestoreStepResult): boolean {
  return result.exitCode !== 0 && isTransientNetworkFailure(result.output);
}

function retryNote(retries: number, result: RestoreStepResult): string {
  const outcome = result.exitCode === 0 ? "then it worked" : "and it still failed";

  return `[Retried ${retries} time${retries === 1 ? "" : "s"} after a dropped connection (TLS handshake or reset), ${outcome}.]`;
}
