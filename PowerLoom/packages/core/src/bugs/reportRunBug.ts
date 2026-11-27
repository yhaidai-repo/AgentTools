import { localItem } from "@powerloom/db";
import { and, eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import type { ActionAgentRun } from "../models/ActionAgentRun";
import type { ActionContext } from "../models/ActionContext";
import type { Outcome } from "../models/Outcome";
import type { RunBugInput } from "../models/RunBugInput";
import { MAX_BUGS_PER_RUN } from "./BugReportRun";
import { BUG_MARKER } from "./bugRule";

const MAX_TASK_TITLE_CHARS = 120;

// A run's bug report (user decision 2026-11-11): proven by what the run read, at most ten a run, filed at once and
// answered with the id to cite. It is filed under the PBI like a chat's; a task without a PBI has no PBI to hang a bug
// on, so there it is a task for a person.
export async function reportRunBug(context: ActionContext, run: ActionAgentRun, input: RunBugInput): Promise<Outcome<{ text: string }>> {
  const problems = [...run.reads.evidenceProblems(input.evidence), ...capProblems(run)];

  if (problems.length > 0) {
    return { ok: false, error: `Not reported, fix and retry: ${problems.join("; ")}.` };
  }

  run.bugReports.count();

  const filed = await fileBug(context, run, withEvidence(input));

  return filed.ok ? { ok: true, value: { text: `Reported as ${filed.value}. Cite it in your result.` } } : filed;
}

function capProblems(run: ActionAgentRun): string[] {
  return run.bugReports.isFull ? [`at most ${MAX_BUGS_PER_RUN} bugs per run; put the rest into your result`] : [];
}

// The evidence the run read goes with the repro, as the next agent and the person read it.
function withEvidence(input: RunBugInput): RunBugInput {
  const lines = input.evidence.map((item) => `- ${item.ref}: ${item.note}`);

  return { ...input, descriptionMd: `${input.descriptionMd.trim()}\n\n**Evidence**\n${lines.join("\n")}` };
}

async function fileBug(context: ActionContext, run: ActionAgentRun, input: RunBugInput): Promise<Outcome<string>> {
  const parent = input.parent?.trim() || (run.task.pbiId === null ? null : String(run.task.pbiId));

  return parent === null ? fileAsHumanTask(context, run, input) : fileUnderPbi(context, run, parent, input);
}

async function fileUnderPbi(context: ActionContext, run: ActionAgentRun, parent: string, input: RunBugInput): Promise<Outcome<string>> {
  const bug = { parent, title: input.title.trim(), descriptionMd: input.descriptionMd.trim(), priority: input.priority ?? null, taskId: run.task.id };
  const origin = { clientRequestId: identityOf(run, parent, input), reportingRunId: run.runId };
  const created = await context.powerloom.reportBug(bug, context.actor, origin);

  return created.ok ? { ok: true, value: `PBI-${created.value.adoId}` } : { ok: false, error: `PowerLoom refused the bug "${bug.title}": ${created.error}` };
}

// The title names the bug under its task, so a replayed call finds the task it made instead of adding another.
async function fileAsHumanTask({ db }: ActionContext, run: ActionAgentRun, input: RunBugInput): Promise<Outcome<string>> {
  const title = `${BUG_MARKER} ${input.title.trim()}`.slice(0, MAX_TASK_TITLE_CHARS);
  const [existing] = await db.select({ id: localItem.id }).from(localItem).where(and(eq(localItem.parentId, run.task.id), eq(localItem.kind, "human"), eq(localItem.title, title)));

  if (existing) {
    return { ok: true, value: existing.id };
  }

  const key = `report-bug:${identityOf(run, run.task.id, input)}`;

  return { ok: true, value: await run.addHumanTask(key, { title, body: input.descriptionMd.trim() }) };
}

function identityOf(run: ActionAgentRun, parent: string, input: RunBugInput): string {
  const report = JSON.stringify([run.task.id, parent, input.title.trim(), input.descriptionMd.trim(), input.priority ?? null]);

  return `${run.agent.id}:${createHash("sha256").update(report).digest("hex")}`;
}
