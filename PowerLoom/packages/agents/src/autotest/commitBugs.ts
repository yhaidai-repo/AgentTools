import { flowMarkersOf } from "@powerloom/core";
import type { localItem, PowerLoomDb } from "@powerloom/db";
import type { AutotestDraft } from "./models/AutotestDraft";
import { renderBug, renderTaskBug } from "./bugTool";
import { insertHumanTask } from "../taskCreation/commitCreatedTasks";
import { createHash } from "node:crypto";

const ACTOR = "agent:autotest";
const AGENT = "autotest";

type ItemRow = typeof localItem.$inferSelect;
type BugDraft = AutotestDraft["bugs"][number];

// Bugs go through PowerLoom's bug endpoint (the same path QA's bugs and a chat's bug_report take): a [BUG] task under
// the PBI plus its bug record, prepared for the pipeline on the next tick. The reporting task goes with it: PowerLoom reads from it
// whether a flow execution found the bug (then the flow handles it, and no trigger fires or batch forms). Returns the created ids in the drafts'
// order, so `bug:<n>` references resolve.
export async function commitBugs(powerloomUrl: string, pbiId: number, bugs: AutotestDraft["bugs"], taskId: string, fetcher: typeof fetch = fetch): Promise<string[]> {
  const ids: string[] = [];

  for (const bug of bugs) {
    const identity = createHash("sha256").update(JSON.stringify([taskId, pbiId, bug])).digest("hex");
    ids.push(await createBug(powerloomUrl, pbiId, bug, `autotest:${identity}`, taskId, fetcher));
  }

  return ids;
}

// A task without a PBI has no PBI to hang a bug record on: each bug is a task for a person titled [BUG], under the test
// task. It carries the task's flow markers, so a flow waits for the bug to be closed. The writer's commit step journals
// them with the report, so a repeated commit does not create them twice.
export async function commitTaskBugs(db: PowerLoomDb, task: ItemRow, runId: number, bugs: AutotestDraft["bugs"]): Promise<string[]> {
  const context = { pbiId: null, vault: task.vault, parentTaskId: task.id, agent: AGENT, runId, depth: 0, docsVault: task.vault, flow: flowMarkersOf(task.data) };
  const ids: string[] = [];

  for (const bug of bugs) {
    ids.push(await insertHumanTask(db, context, { title: `[BUG] ${bug.title}`, body: renderTaskBug(bug, task.id), data: {} }));
  }

  return ids;
}

async function createBug(powerloomUrl: string, pbiId: number, bug: BugDraft, clientRequestId: string, taskId: string, fetcher: typeof fetch): Promise<string> {
  const body = { parent: String(pbiId), title: bug.title, descriptionMd: renderBug(bug, pbiId), priority: bug.priority, actor: ACTOR, clientRequestId, reportingTaskId: taskId };
  const response = await fetcher(`${powerloomUrl}/api/bugs`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  if (!response.ok) {
    throw new Error(`PowerLoom refused the bug "${bug.title}": ${response.status} ${(await response.text()).slice(0, 300)}`);
  }

  // ReportedBug: the bug is a child work item; its page is PBI-<adoId>.
  const created = (await response.json()) as { adoId: number };

  return `PBI-${created.adoId}`;
}
