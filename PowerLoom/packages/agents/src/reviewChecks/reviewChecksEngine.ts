import { rm } from "node:fs/promises";
import { join } from "node:path";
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
 * Runs a review's checks and returns the warnings and errors the PR adds. The merge base is checked out beside the PR's checkout, both go into a sandbox of their own (removed
 * afterwards, with the base checkout), the packages are restored from the base's files, and each check runs on both trees (see runChecks). Whatever goes wrong is a skipped
 * check in the report: the review never fails because of its checks.
 */
export async function runReviewChecks(deps: AgentDeps, input: ReviewChecksInput): Promise<CheckReport> {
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

  handle.identify({ owner: `${runOwnerPrefix()}checks-${input.runId}`, ttlMinutes: Math.ceil(input.limits.totalMs / MS_PER_MINUTE) + SANDBOX_MARGIN_MINUTES });

  try {
    await deps.repoCache.checkoutCommit(input.repo, input.checkout.mergeBase, basePath);

    const host = await openCheckSandbox(deps, access, handle, { folder: input.repo.name, headPath: input.checkout.path, baseParent, basePath });

    return "skipped" in host ? allSkipped(input, host.skipped) : await runChecks(requestOf(input, host));
  } catch (error) {
    return allSkipped(input, `could not run: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await handle.remove();
    await deps.repoCache.removeCheckout(input.repo, basePath).catch(() => undefined);
    await rm(baseParent, { recursive: true, force: true });
  }
}

function requestOf(input: ReviewChecksInput, host: CheckRunRequest["host"]): CheckRunRequest {
  const present = (file: DiffFile) => file.status !== "binary";

  return {
    host,
    checks: input.checks,
    headFiles: input.files.filter((file) => present(file) && file.status !== "deleted").map((file) => file.path),
    baseFiles: input.files.filter((file) => present(file) && file.status !== "added").map((file) => file.oldPath ?? file.path),
    renamed: Object.fromEntries(input.files.filter((file) => file.oldPath !== null).map((file) => [file.oldPath as string, file.path])),
    limits: input.limits,
  };
}

function allSkipped(input: ReviewChecksInput, reason: string): CheckReport {
  return { checks: input.checks.map((check) => ({ name: check.name, skipped: reason, added: 0 })), findings: [], omitted: 0, notes: [] };
}
