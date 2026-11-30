import { decisionForm, flowMarkersOf, renderHumanTaskBody, runConfigOf, type HumanTaskData } from "@powerloom/core";
import { handoff, localItem, type PowerLoomDb } from "@powerloom/db";
import type { AgentDeps } from "../models/AgentDeps";
import { and, eq, ne } from "drizzle-orm";
import { insertHumanTask } from "../taskCreation/commitCreatedTasks";

type ItemRow = typeof localItem.$inferSelect;

const ACTOR = "agent-runner";
const TITLE_MAX = 120;

// The task types the run config says the task must hand off to (a flow node's required calls) that no run of the task has
// handed off to yet. A hand-off that only asks doesn't count: the task runs again after the answer and still owes the hand-on.
export async function owedHandoffsOf(db: PowerLoomDb, task: ItemRow): Promise<string[]> {
  const required = runConfigOf(task.data).mustHandOff;

  if (required.length === 0) {
    return [];
  }

  const handedOff = await handedOffTasks(db, task.id);

  return required.filter((kind) => !handedOff.has(kind));
}

/** The tasks any run of the task has handed off to, other than to ask, by their type. */
export async function handedOffTasks(db: PowerLoomDb, taskId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ kind: localItem.kind, id: localItem.id })
    .from(handoff)
    .innerJoin(localItem, eq(localItem.id, handoff.toItemId))
    .where(and(eq(handoff.fromTaskId, taskId), eq(handoff.toKind, "agent"), ne(handoff.intent, "ask")));

  return new Map(rows.map((row) => [row.kind, row.id]));
}

/** How the settlement names a missing required hand-off. */
export function owedHandoffOutput(kind: string): string {
  return `the hand-off to ${kind} (hand_off to ${kind}, intent continue)`;
}

// A blocked task whose flow node requires a hand-off the run never made: nothing would run it again, so the person gets
// one task that names the missing calls (inside the task's execution, so the flow waits for it). Re-run hands off.
export async function askUserAboutMissingHandoffs(deps: Pick<AgentDeps, "db" | "powerloomUrl">, task: ItemRow, runId: number, kinds: string[]): Promise<string> {
  const { db } = deps;
  const title = `${task.id} must hand off to ${kinds.join(", ")}`.slice(0, TITLE_MAX);
  const [asked] = await db.select({ id: localItem.id }).from(localItem).where(and(eq(localItem.parentId, task.id), eq(localItem.kind, "human"), eq(localItem.status, "open"), eq(localItem.title, title)));

  return asked ? asked.id : insertMissingHandoffsTask(deps.powerloomUrl, task, runId, title, kinds);
}

function insertMissingHandoffsTask(powerloomUrl: string, task: ItemRow, runId: number, title: string, kinds: string[]): Promise<string> {
  const context = { pbiId: task.pbiId, vault: task.vault, parentTaskId: task.id, agent: ACTOR, runId, depth: 0, docsVault: task.vault, flow: flowMarkersOf(task) };
  const human = missingHandoffsTask(task.id, kinds);

  return insertHumanTask(powerloomUrl, { rootRunId: runId, stepKey: "missing-handoffs" }, context, { title, body: renderHumanTaskBody(human), data: human });
}

export function missingHandoffsTask(taskId: string, kinds: string[]): HumanTaskData {
  const calls = kinds.join(", ");

  return {
    why: `${taskId}'s run ended without handing off to ${calls}, which its flow requires; ${taskId} is blocked and nothing else creates the next step.`,
    solves: `The flow goes on: ${calls} gets its task from ${taskId}'s agent.`,
    steps: [{
      action: `Continue ${taskId} so its agent hands off to ${calls}, or create the ${calls} task yourself and close ${taskId}`,
      source: "other",
      resource: `Task ${taskId}`,
      query: null,
      timeRange: null,
      reportBack: "Choose what you did in the form",
    }],
    form: decisionForm("What did you do?", ["Re-ran the task", "Created the task myself"], "Which task you created, if any"),
  };
}
