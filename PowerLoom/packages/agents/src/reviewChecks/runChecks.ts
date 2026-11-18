import type { RepoCheck } from "@powerloom/core";
import { addedFindings, withoutRepeats } from "./addedFindings";
import { isPrepared, prepareCheck } from "./checkCommand";
import type { CheckFinding } from "./models/CheckFinding";
import type { CheckReport } from "./models/CheckReport";
import type { CheckRun } from "./models/CheckRun";
import type { CheckRunContext } from "./models/CheckRunContext";
import type { CheckRunRequest } from "./models/CheckRunRequest";
import type { CheckStatus } from "./models/CheckStatus";
import type { CommandOutcome } from "./models/CommandOutcome";
import type { PreparedCheck } from "./models/PreparedCheck";
import type { SkippedCheck } from "./models/SkippedCheck";
import type { TreeFindings } from "./models/TreeFindings";
import type { TreeRun } from "./models/TreeRun";
import { parseDiagnostics } from "./parseDiagnostics";

const TAIL_CHARS = 400;

/**
 * The warnings and errors the change adds. Each check runs on the head tree first; when it prints findings it runs again on the base tree (the merge base) and only
 * the head findings the base does not have are reported, so a warning that was already there is never blamed on the change. A check that prints none ends there:
 * one run. A tree a check has built in is put back before the next check runs in it. Every failure is a skipped check (it timed out, failed without printing a finding,
 * the time ran out), never an error of the review.
 */
export async function runChecks(request: CheckRunRequest): Promise<CheckReport> {
  const context: CheckRunContext = { request, now: request.now ?? Date.now, usedFolders: new Set() };
  const runs: CheckRun[] = [];

  for (const check of request.checks) {
    runs.push(await runCheck(context, check));
  }

  const found = runs.flatMap(findingsOf);
  const ordered = [...found.filter((finding) => finding.severity === "error"), ...found.filter((finding) => finding.severity !== "error")];

  return {
    checks: request.checks.map((check, index) => statusOf(check, runs[index])),
    findings: ordered.slice(0, request.limits.maxFindings),
    omitted: Math.max(0, ordered.length - request.limits.maxFindings),
    notes: runs.flatMap((run) => ("notes" in run ? run.notes : [])),
  };
}

function findingsOf(run: CheckRun): CheckFinding[] {
  return "findings" in run ? run.findings : [];
}

function statusOf(check: RepoCheck, run: CheckRun): CheckStatus {
  return "skipped" in run
    ? { name: check.name, skipped: run.skipped, added: 0, truncated: false }
    : { name: check.name, skipped: null, added: run.findings.length, truncated: run.truncated };
}

async function runCheck(context: CheckRunContext, check: RepoCheck): Promise<CheckRun> {
  const { request } = context;
  const head = await runInTree(context, check, request.headFiles, request.host.folders.head);

  if ("skipped" in head) {
    return head;
  }

  if (head.findings.length === 0) {
    return { findings: [], notes: truncationNotes(check, head.truncated), truncated: head.truncated };
  }

  const base = await runInTree(context, check, request.baseFiles, request.host.folders.base);

  return "skipped" in base ? withoutBase(check, head, base) : comparedWithBase(request, check, head, base);
}

// A base with no file for the check to take means the change adds them all: every head finding is the change's. Any other skipped base run leaves it unknown.
function withoutBase(check: RepoCheck, head: TreeFindings, base: SkippedCheck): CheckRun {
  if (base.noFiles) {
    return { findings: head.findings, notes: [...truncationNotes(check, head.truncated), ...errorNotes(check, head.hasErrors)], truncated: head.truncated };
  }

  return { skipped: `could not tell what the change adds: the base run ${base.skipped}`, noFiles: false };
}

function comparedWithBase(request: CheckRunRequest, check: RepoCheck, head: TreeFindings, base: TreeFindings): CheckRun {
  const baseFindings = base.findings.map((finding) => ({ ...finding, path: request.renamed[finding.path] ?? finding.path }));
  const truncated = head.truncated || base.truncated;

  return { findings: addedFindings(head.findings, baseFindings), notes: [...truncationNotes(check, truncated), ...errorNotes(check, head.hasErrors)], truncated };
}

function truncationNotes(check: RepoCheck, truncated: boolean): string[] {
  return truncated ? [`${check.name}: the output was cut (too many distinct findings, or the sandbox cut it), so some findings may be missing`] : [];
}

function errorNotes(check: RepoCheck, hasErrors: boolean): string[] {
  return hasErrors ? [`${check.name}: the head has errors; the checks build offline, so if the change adds packages the errors may come from that`] : [];
}

async function runInTree(context: CheckRunContext, check: RepoCheck, files: string[], folder: string): Promise<TreeRun> {
  const prepared = prepareCheck(check.command, files, context.request.limits.maxFiles);

  if (!isPrepared(prepared)) {
    return prepared;
  }

  const timeoutMs = Math.min(context.request.limits.commandTimeoutMs, context.request.deadline - context.now());

  if (timeoutMs <= 0) {
    return { skipped: "was not run: the time for the review's checks was used up", noFiles: false };
  }

  const stale = await freshTree(context, folder);

  return stale === null ? treeRunOf(await context.request.host.run(prepared.line, folder, timeoutMs), prepared, context.request) : { skipped: stale, noFiles: false };
}

// The first check in a tree finds it as copied in; each later one gets it copied in again.
async function freshTree(context: CheckRunContext, folder: string): Promise<string | null> {
  const wasUsed = context.usedFolders.has(folder);

  context.usedFolders.add(folder);

  return wasUsed ? context.request.host.refresh(folder) : null;
}

function treeRunOf(outcome: CommandOutcome, prepared: PreparedCheck, request: CheckRunRequest): TreeRun {
  const folders = [request.host.folders.head, request.host.folders.base];
  const findings = withoutRepeats(parseDiagnostics(outcome.diagnostics, { workspaceFolders: folders, cdFolder: prepared.cdFolder }));

  if (outcome.timedOut) {
    return { skipped: "timed out", noFiles: false };
  }

  if (findings.length === 0 && outcome.exitCode !== 0) {
    return { skipped: `failed without a finding (${outcome.exitCode === null ? "not run" : `exit code ${outcome.exitCode}`}): ${outcome.tail.slice(-TAIL_CHARS)}`, noFiles: false };
  }

  return { findings, hasErrors: findings.some((finding) => finding.severity === "error"), truncated: outcome.truncated };
}
