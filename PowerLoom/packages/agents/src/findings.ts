import type { localItem } from "@powerloom/db";
import { commitRunOutputs } from "./outputs/commitRunOutputs";
import { idsOf } from "./taskCreation/commitCreatedTasks";
import type { FindingDraft } from "./techWriter/models/FindingDraft";

type ItemRow = typeof localItem.$inferSelect;

// Each finding becomes an item for the user's review (numbered across the app), linked to the task's PBI when there is one and to the
// task it came from (user decision 2026-10-02): one step PowerLoom writes, journaled for the run. Returns the new ids.
export async function insertFindings(powerloomUrl: string, task: ItemRow, runId: number, findings: FindingDraft[], fetcher?: typeof fetch): Promise<string[]> {
  if (findings.length === 0) {
    return [];
  }

  const items = findings.map((finding) => findingItem(task, finding));

  return idsOf(await commitRunOutputs(powerloomUrl, runId, { rootRunId: runId, stepKey: "findings" }, [{ kind: "items", payload: { executionId: null, items } }], fetcher));
}

function findingItem(task: ItemRow, finding: FindingDraft): object {
  const { type, project, impact, action, evidence, options } = finding;

  return {
    prefix: "F", pbiId: task.pbiId, globalNumber: true, kind: "finding", vault: task.vault, parentId: task.id, flowExecutionId: task.flowExecutionId, title: finding.title.slice(0, 120), status: "open", assignee: "human", body: finding.text,
    data: { type, project, impact, action, evidence, default: finding.default, options, ...(finding.form ? { form: finding.form } : {}) }, output: false, createdByRun: true,
  };
}
