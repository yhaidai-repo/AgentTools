import { setTimeout as delay } from "node:timers/promises";
import type { GitRetryPolicy } from "../models/GitRetryPolicy";
import { GitCommandError } from "./GitCommandError";

export const DEFAULT_GIT_RETRY_ATTEMPTS = 4;
export const DEFAULT_GIT_RETRY_FIRST_DELAY_MS = 10_000;

// Failures of the connection itself, which a later try may not meet (KI-028: the TLS handshake to Azure DevOps cut off now and
// then, gone minutes later). A refusal of the remote (sign-in, a missing repo or ref) and the runner's own timeout are not here:
// trying again would only repeat them, or wait out the timeout again.
const TRANSIENT_FAILURES = [
  /unexpected eof/i,
  /ssl_error_syscall/i,
  /gnutls_handshake\(\) failed/i,
  /connection reset/i,
  /connection timed out/i,
  /operation timed out/i,
  /failed to connect to/i,
  /could not resolve host/i,
  /the remote end hung up unexpectedly/i,
  /early eof/i,
  /http\/2 stream \d+ was not closed cleanly/i,
  /returned error: 5\d\d/i,
  /rpc failed; http 5\d\d/i,
];

// An HTTP 4xx is the remote refusing, even when git then reports the connection as cut off (a push too large for the server:
// "HTTP 413" followed by "the remote end hung up unexpectedly").
const REMOTE_REFUSAL = /returned error: 4\d\d|http 4\d\d/i;

/** Whether `error` is a git command that failed on the connection, judged on all git said (not the shortened message). */
export function isTransientGitFailure(error: unknown): boolean {
  if (!(error instanceof GitCommandError) || error.timedOut) {
    return false;
  }

  return isTransientGitOutput(error.stderr);
}

export function isTransientGitOutput(stderr: string): boolean {
  if (REMOTE_REFUSAL.test(stderr)) {
    return false;
  }

  return TRANSIENT_FAILURES.some((pattern) => pattern.test(stderr));
}

/** Runs `call` (one git command that reaches a remote) and tries it again with a growing wait while it fails on a transient
 *  network or TLS error; any other failure, and the last try's, is thrown as it came. Each retry is logged. */
export async function withGitNetworkRetry<T>(call: () => Promise<T>, command: string, policy: GitRetryPolicy = {}): Promise<T> {
  const attempts = policy.attempts ?? DEFAULT_GIT_RETRY_ATTEMPTS;
  const firstDelayMs = policy.firstDelayMs ?? DEFAULT_GIT_RETRY_FIRST_DELAY_MS;
  let attempt = 1;
  let outcome = await tryOnce(call);

  while (outcome.error && attempt < attempts && isTransientGitFailure(outcome.error)) {
    const waitMs = firstDelayMs * 2 ** (attempt - 1);

    console.warn(`${command}: transient network failure on try ${attempt} of ${attempts}, trying again in ${Math.round(waitMs / 1000)} s: ${String(outcome.error)}`);
    await delay(waitMs);
    attempt += 1;
    outcome = await tryOnce(call);
  }

  if (outcome.error) {
    throw outcome.error;
  }

  return outcome.value as T;
}

async function tryOnce<T>(call: () => Promise<T>): Promise<{ value?: T; error?: unknown }> {
  try {
    return { value: await call() };
  } catch (error) {
    return { error: error ?? new Error("git failed") };
  }
}
