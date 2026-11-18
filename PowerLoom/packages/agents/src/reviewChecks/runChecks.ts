import type { RepoCheck } from "@powerloom/core";
import { addedFindings, withoutRepeats } from "./addedFindings";
import { isPrepared, prepareCheck, type PreparedCheck } from "./checkCommand";
import type { CheckFinding } from "./models/CheckFinding";
import type { CheckReport } from "./models/CheckReport";
import type { CheckRunRequest } from "./models/CheckRunRequest";
import type { CheckStatus } from "./models/CheckStatus";
import type { CommandOutcome } from "./models/CommandOutcome";
import { parseDiagnostics } from "./parseDiagnostics";

const TAIL_CHARS = 400;

type Skipped = { skipped: string; noFiles?: true };
/** One check in one tree: what it printed. */
type TreeRun = { findings: CheckFinding[]; hasErrors: boolean; truncated: boolean } | Skipped;
/** One check on the change: the findings it adds and what the reader should know about them. */
type CheckRun = { findings: CheckFinding[]; notes: string[] } | Skipped;

/**
 * The warnings and errors the change adds. Each check runs on the head tree first; when it prints findings it runs again on the base tree (the merge base) and only
 * the head findings the base does not have are reported, so a warning that was already there is never blamed on the change. A check that prints none ends there:
 * one run. Every failure is a skipped check (it timed out, failed without printing a finding, the time ran out), never an error of the review.
 */
export async function runChecks(request: CheckRunRequest): Promise<CheckReport> {
  const now = request.now ?? Date.now;
  const deadline = now() + request.limits.totalMs;
  const statuses: CheckStatus[] = [];
  const found: CheckFinding[] = [];
  const notes: string[] = [];

  for (const check of request.checks) {
    const run = await runCheck(request, check, deadline, now);

    statuses.push({ name: check.name, skipped: "skipped" in run ? run.skipped : null, added: "findings" in run ? run.findings.length : 0 });

    if ("findings" in run) {
      found.push(...run.findings);
      notes.push(...run.notes);
    }
  }

  const ordered = [...found.filter((finding) => finding.severity === "error"), ...found.filter((finding) => finding.severity !== "error")];

  return { checks: statuses, findings: ordered.slice(0, request.limits.maxFindings), omitted: Math.max(0, ordered.length - request.limits.maxFindings), notes };
}

async function runCheck(request: CheckRunRequest, check: RepoCheck, deadline: number, now: () => number): Promise<CheckRun> {
  const head = await runInTree(request, check, request.headFiles, request.host.folders.head, deadline, now);

  if ("skipped" in head) {
    return head;
  }

  if (head.findings.length === 0) {
    return { findings: [], notes: truncationNotes(check, head.truncated) };
  }

  const base = await runInTree(request, check, request.baseFiles, request.host.folders.base, deadline, now);

  if ("skipped" in base && base.noFiles) {
    return { findings: head.findings, notes: errorNotes(check, head.hasErrors) };
  }

  if ("skipped" in base) {
    return { skipped: `could not tell what the change adds: the base run ${base.skipped}` };
  }

  const baseFindings = base.findings.map((finding) => ({ ...finding, path: request.renamed[finding.path] ?? finding.path }));

  return { findings: addedFindings(head.findings, baseFindings), notes: [...truncationNotes(check, head.truncated || base.truncated), ...errorNotes(check, head.hasErrors)] };
}

function truncationNotes(check: RepoCheck, truncated: boolean): string[] {
  return truncated ? [`${check.name}: the sandbox cut the command's output, so some findings may be missing`] : [];
}

function errorNotes(check: RepoCheck, hasErrors: boolean): string[] {
  return hasErrors ? [`${check.name}: the head has errors; the checks build offline, so if the change adds packages the errors may come from that`] : [];
}

async function runInTree(request: CheckRunRequest, check: RepoCheck, files: string[], folder: string, deadline: number, now: () => number): Promise<TreeRun> {
  const prepared = prepareCheck(check.command, files, request.limits.maxFiles);

  if (!isPrepared(prepared)) {
    return prepared;
  }

  const timeoutMs = Math.min(request.limits.commandTimeoutMs, deadline - now());

  if (timeoutMs <= 0) {
    return { skipped: "was not run: the time for the review's checks was used up" };
  }

  return treeRunOf(await request.host.run(prepared.line, folder, timeoutMs), prepared, request);
}

function treeRunOf(outcome: CommandOutcome, prepared: PreparedCheck, request: CheckRunRequest): TreeRun {
  const folders = [request.host.folders.head, request.host.folders.base];
  const findings = withoutRepeats(parseDiagnostics(outcome.diagnostics, { workspaceFolders: folders, cdFolder: prepared.cdFolder }));

  if (outcome.timedOut) {
    return { skipped: "timed out" };
  }

  if (findings.length === 0 && outcome.exitCode !== 0) {
    return { skipped: `failed without a finding (${outcome.exitCode === null ? "not run" : `exit code ${outcome.exitCode}`}): ${outcome.tail.slice(-TAIL_CHARS)}` };
  }

  return { findings, hasErrors: findings.some((finding) => finding.severity === "error"), truncated: outcome.truncated };
}
