import type { RepoRef, RunRepoRecord } from "@agenttools/runtime";
import { handOverLeftoverRun } from "../sandbox/handOverLeftoverRun";
import type { LeftoverRunCache } from "./models/LeftoverRunCache";
import type { SandboxAccess } from "../sandbox/models/SandboxAccess";

/** How often taking a cut-off run's branch is tried before its git dir is parked for a person. */
export const MAX_IMPORT_ATTEMPTS = 3;

/** A run that a crash cut off, at the runner's start: its branch is taken through a throwaway sandbox, then its git dir goes. A run repo whose branch was
 *  not taken is never removed: without a sandbox service nothing can make its bundle, and a failed try is counted until the repo is parked for a person
 *  (MAX_IMPORT_ATTEMPTS), so one that cannot be taken is not tried at every start. Returns the line for the log. */
export async function importLeftoverRun(cache: LeftoverRunCache, access: SandboxAccess | null, record: RunRepoRecord): Promise<string> {
  const repo = { name: record.repo, remoteUrl: "", defaultBranch: "" };
  const who = `run ${record.runId} of ${record.repo}`;

  if (record.isImported !== true && access === null) {
    return `${who}: there is no sandbox service to make the bundle of its branch; its git dir is kept`;
  }

  try {
    const isTaken = record.isImported === true || (access !== null && (await handOverLeftoverRun(cache, access, record, repo)));

    await cache.removeRunRepo(repo, record.runId);

    return `${who}: ${isTaken ? "its branch is in the repo" : "no commit to take"}, its git dir is removed`;
  } catch (error) {
    return keepAfterFailure(cache, repo, record, error);
  }
}

async function keepAfterFailure(cache: LeftoverRunCache, repo: RepoRef, record: RunRepoRecord, error: unknown): Promise<string> {
  const attempts = await cache.noteFailedRunImport(repo, record.runId).catch(() => 0);
  const why = error instanceof Error ? error.message : String(error);
  const outcome = attempts >= MAX_IMPORT_ATTEMPTS ? `tried ${attempts} times; its git dir is kept for a person and not tried again` : `try ${attempts} of ${MAX_IMPORT_ATTEMPTS}; its git dir is kept`;

  return `run ${record.runId} of ${record.repo}: its branch could not be taken (${why}); ${outcome}`;
}
