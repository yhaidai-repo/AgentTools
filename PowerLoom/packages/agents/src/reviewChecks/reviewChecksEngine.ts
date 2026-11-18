import { rm } from "node:fs/promises";
import { join } from "node:path";
import { RESTORE_CALL_TIMEOUT_MS } from "@powerloom/sandbox";
import { runOwnerPrefix } from "../devHubTools";
import type { AgentDeps } from "../models/AgentDeps";
import type { DiffFile } from "../review/models/DiffFile";
import { reviewCheckoutsRoot } from "../review/reviewCheckouts";
import { RunSandboxHandle } from "../sandbox/RunSandboxHandle";
import type { CheckReport } from "./models/CheckReport";
import type { CheckRunRequest } from "./models/CheckRunRequest";
import type { ReviewChecksInput } from "./models/ReviewChecksInput";
import { openCheckSandbox } from "./openCheckSandbox";
import { runChecks } from "./runChecks";

const SANDBOX_MARGIN_MINUTES = 10;
const MS_PER_MINUTE = 60_000;

/**
 * Runs a review's checks and returns the warnings and errors the PR adds. The merge base is checked out beside the PR's checkout, both go into a sandbox of its own (removed
 * afterwards, with the base checkout), the packages are restored from the base's files, and each check runs on both trees (see runChecks). The time for all of it, copying and
 * restoring included, starts now; the sandbox outlives the longest restore plus that time. Whatever goes wrong is a skipped check in the report: the review never fails
 * because of its checks.
 */
export async function runReviewChecks(deps: AgentDeps, input: ReviewChecksInput): Promise<CheckReport> {
  const deadline = Date.now() + input.limits.totalMs;

  if (input.checks.length === 0) {
    return { checks: [], findings: [], omitted: 0, notes: [] };
  }

  if (!deps.sandbox) {
    return allSkipped(input, "there is no sandbox service on this host (SANDBOX_URL and SANDBOX_TOKEN)");
  }

  const access = deps.sandbox;
  const handle = new RunSandboxHandle(access, { current: null });
  const baseParent = join(reviewCheckoutsRoot(deps, input.runId), "base");
  const basePath = join(baseParent, input.repo.name);

  handle.identify({ owner: `${runOwnerPrefix()}checks-${input.runId}`, ttlMinutes: sandboxMinutes(input) });

  try {
    await deps.repoCache.checkoutCommit(input.repo, input.checkout.mergeBase, basePath);

    const host = await openCheckSandbox(deps, access, handle, { folder: input.repo.name, headPath: input.checkout.path, baseParent, basePath });

    return "skipped" in host ? allSkipped(input, host.skipped) : await runChecks({ ...requestOf(input), host, deadline });
  } catch (error) {
    return allSkipped(input, `could not run: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await quietly("removing the sandbox", () => handle.remove());
    await quietly("removing the merge-base checkout", () => deps.repoCache.removeCheckout(input.repo, basePath));
    await quietly("removing the merge-base folder", () => rm(baseParent, { recursive: true, force: true }));
  }
}

// The service removes the sandbox after this long whatever happens, so it must cover the longest restore and then all of the checks' time.
function sandboxMinutes(input: ReviewChecksInput): number {
  return Math.ceil((RESTORE_CALL_TIMEOUT_MS + input.limits.totalMs) / MS_PER_MINUTE) + SANDBOX_MARGIN_MINUTES;
}

// A cleanup step that fails is logged and the next one still runs: the review is not lost for a folder that would not go.
async function quietly(what: string, step: () => Promise<unknown>): Promise<void> {
  try {
    await step();
  } catch (error) {
    console.error(`review checks: ${what} failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function requestOf(input: ReviewChecksInput): Omit<CheckRunRequest, "host" | "deadline"> {
  const present = (file: DiffFile) => file.status !== "binary";

  return {
    checks: input.checks,
    headFiles: input.files.filter((file) => present(file) && file.status !== "deleted").map((file) => file.path),
    baseFiles: input.files.filter((file) => present(file) && file.status !== "added").map((file) => file.oldPath ?? file.path),
    renamed: Object.fromEntries(input.files.filter((file) => file.oldPath !== null).map((file) => [file.oldPath as string, file.path])),
    limits: input.limits,
  };
}

function allSkipped(input: ReviewChecksInput, reason: string): CheckReport {
  return { checks: input.checks.map((check) => ({ name: check.name, skipped: reason, added: 0, truncated: false })), findings: [], omitted: 0, notes: [] };
}
