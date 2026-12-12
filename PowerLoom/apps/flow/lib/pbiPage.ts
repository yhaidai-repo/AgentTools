import { ATTACHMENT_SUMMARY_COLUMNS, NON_TASK_KINDS, loadChangedAt, parentPbi, readBug, readDescendantItems } from "@powerloom/core";
import { attachment, flow, flowExecution, localItem, workItem } from "@powerloom/db";
import { and, asc, desc, eq, inArray, ne, notInArray, or, sql } from "drizzle-orm";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import type { PbiExecution } from "@/models/PbiExecution";
import type { PbiPage } from "@/models/PbiPage";
import { getDb } from "./db";
import { loadExecutionBadges } from "./executionBadges";
import { unlessFlowTablesMissing } from "./flowTables";

// The latest executions on the page; older ones stay on the Executions page.
const EXECUTION_LIMIT = 20;

/** The PBI of the vault with what its page shows; null when the vault has no such PBI. */
export async function loadPbiPage(adoId: number, vault: string): Promise<PbiPage | null> {
  const pbi = await loadPbi(adoId, vault);

  if (!pbi) {
    return null;
  }

  const [parent, bug, below, attachments, tasks, executions, changedAt] = await Promise.all([parentOf(adoId), readBug(getDb(), adoId), readDescendantItems(getDb(), adoId), loadAttachments(adoId), loadTasks(adoId), loadExecutions(adoId, vault), loadChangedAt(getDb(), adoId)]);
  const isBug = (item: (typeof below)[number]) => item.type === "Bug" || item.bugSource !== null;

  return { pbi: { ...pbi, bugSource: bug?.source ?? null, changedAt }, parent, children: below.filter((item) => !isBug(item)), bugs: below.filter(isBug), attachments, tasks, executions: executions ?? [] };
}

async function loadPbi(adoId: number, vault: string) {
  const [pbi] = await getDb()
    .select({ adoId: workItem.adoId, title: workItem.title, type: workItem.type, pipelineStatus: workItem.pipelineStatus, priority: workItem.priority, assignedTo: workItem.assignedTo, descriptionMd: workItem.descriptionMd, acceptanceCriteriaMd: workItem.acceptanceCriteriaMd })
    .from(workItem)
    .where(and(eq(workItem.adoId, adoId), eq(workItem.vault, vault)));

  return pbi ?? null;
}

async function parentOf(adoId: number): Promise<PbiPage["parent"]> {
  const parent = await parentPbi(getDb(), adoId);

  return parent && { adoId: parent.adoId, title: parent.title };
}

function loadAttachments(adoId: number) {
  return getDb().select(ATTACHMENT_SUMMARY_COLUMNS).from(attachment).where(eq(attachment.pbiId, adoId)).orderBy(asc(attachment.id));
}

// The data keys a task row reads: the flow node of its tag and needsWeb of its state.
const LISTED_DATA = sql<unknown>`json_build_object('flowNodeId', ${localItem.data}->'flowNodeId', 'needsWeb', ${localItem.data}->'needsWeb')`;

// The PBI's tasks (an action, not a question, finding, human task or result; a deleted one stays out of the pages).
function loadTasks(adoId: number) {
  return getDb()
    .select({ id: localItem.id, kind: localItem.kind, status: localItem.status, assignee: localItem.assignee, title: localItem.title, heldBy: localItem.heldBy, data: LISTED_DATA, flowExecutionId: localItem.flowExecutionId, parentId: localItem.parentId, pbiId: localItem.pbiId })
    .from(localItem)
    .where(and(eq(localItem.pbiId, adoId), ne(localItem.status, "deleted"), notInArray(localItem.kind, [...NON_TASK_KINDS])))
    .orderBy(localItem.id);
}

// Executions that target the PBI itself (older ones) or one of its tasks; null when the flow tables are missing.
function loadExecutions(adoId: number, vault: string): Promise<PbiExecution[] | null> {
  const ofItsTasks = inArray(flowExecution.itemId, getDb().select({ id: localItem.id }).from(localItem).where(eq(localItem.pbiId, adoId)));

  return unlessFlowTablesMissing(async () => {
    const rows = await getDb()
      .select({ id: flowExecution.id, flowName: flow.name, status: flowExecution.status, startedAt: flowExecution.startedAt })
      .from(flowExecution)
      .innerJoin(flow, eq(flow.id, flowExecution.flowId))
      .where(and(eq(flowExecution.vault, vault), or(eq(flowExecution.pbiId, adoId), ofItsTasks)))
      .orderBy(desc(flowExecution.startedAt), desc(flowExecution.id))
      .limit(EXECUTION_LIMIT);

    const badges = await loadExecutionBadges(rows);

    return rows.map((row) => ({ id: row.id, flowName: row.flowName, badge: badges.get(row.id) as ExecutionBadge, startedAt: row.startedAt.toISOString() }));
  });
}
