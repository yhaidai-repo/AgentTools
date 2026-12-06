import { agentRun, attachment, flow, flowExecution, localItem, pullRequest, reviewComment, runResult, taskSchedule, testCase, vaultCapture, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { OwnedRecord } from "../models/OwnedRecord";
import type { OwnerFamily } from "../models/OwnerFamily";
import { executionRef } from "./refNames";

type OwnershipCheck = (db: PowerLoomDb, record: OwnedRecord, vaults: readonly string[]) => Promise<boolean>;

// Whether one of the given vaults owns what each family names (report PR-01a236c5): an agent run reads only its own
// vault's references, a chat session its own and the ones the Other vaults for chats setting allows. Each check asks
// the database for the one row in those vaults; a record that is missing, another vault's, or whose owner can't be
// established any more answers false.
const OWNERSHIP: Record<OwnerFamily, OwnershipCheck> = {
  PBI: pbiInVaults,
  TASK: taskInVaults,
  RUN: runInVaults,
  FX: executionInVaults,
  ATT: attachmentInVaults,
  // readFactRef reads the registers of the caller's vaults only, so a fact it finds is always one of theirs.
  FACT: async () => true,
  // readCaseRef reads the test cases of the caller's vaults only, so a case it finds is always one of theirs.
  CASE: async () => true,
  DRAFT: draftInVaults,
  TC: testCaseInVaults,
  RESULT: resultInVaults,
  FLOW: flowInVaults,
  SCHEDULE: scheduleInVaults,
  PR: pullRequestInVaults,
  COMMENT: commentInVaults,
  VAULT: async (_db, record, vaults) => vaults.includes(record.id),
};

export function refInVaults(db: PowerLoomDb, record: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  return OWNERSHIP[record.family](db, record, vaults);
}

/** The PBIs of the vaults, as a subquery for `inArray`. */
export function pbisOfVaults(db: PowerLoomDb, vaults: readonly string[]) {
  return db.select({ adoId: workItem.adoId }).from(workItem).where(inArray(workItem.vault, [...vaults]));
}

async function pbiInVaults(db: PowerLoomDb, ref: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const rows = await db.select({ id: workItem.adoId }).from(workItem).where(and(eq(workItem.adoId, Number(ref.id)), inArray(workItem.vault, [...vaults]))).limit(1);

  return rows.length > 0;
}

// An item's vault is its PBI's (a database trigger copies it); a TASK version (:plan, :build) is its work owner's, which
// is the task's PBI or its root task, in the same vault.
async function taskInVaults(db: PowerLoomDb, ref: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const rows = await db.select({ id: localItem.id }).from(localItem).where(and(eq(localItem.id, ref.id), inArray(localItem.vault, [...vaults]))).limit(1);

  return rows.length > 0;
}

async function runInVaults(db: PowerLoomDb, ref: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const rows = await db.select({ id: agentRun.id }).from(agentRun).where(and(eq(agentRun.id, Number(ref.id)), inArray(runOwnerVault(agentRun.id), [...vaults]))).limit(1);

  return rows.length > 0;
}

async function executionInVaults(db: PowerLoomDb, ref: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const rows = await db.select({ id: flowExecution.id }).from(flowExecution).where(and(eq(flowExecution.id, executionRef(ref.id)), inArray(flowExecution.vault, [...vaults]))).limit(1);

  return rows.length > 0;
}

// An upload belongs to its PBI, else to the task it is attached to (the order refFile locates it in).
async function attachmentInVaults(db: PowerLoomDb, ref: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const owner = sql<string | null>`coalesce(${workItem.vault}, ${localItem.vault})`;
  const rows = await db
    .select({ id: attachment.id })
    .from(attachment)
    .leftJoin(workItem, eq(workItem.adoId, attachment.pbiId))
    .leftJoin(localItem, eq(localItem.id, attachment.itemId))
    .where(and(eq(attachment.id, Number(ref.id)), inArray(owner, [...vaults])))
    .limit(1);

  return rows.length > 0;
}

async function draftInVaults(db: PowerLoomDb, ref: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const rows = await db
    .select({ id: vaultCapture.id })
    .from(vaultCapture)
    .innerJoin(workItem, eq(workItem.adoId, vaultCapture.pbiId))
    .where(and(eq(vaultCapture.id, Number(ref.id)), inArray(workItem.vault, [...vaults])))
    .limit(1);

  return rows.length > 0;
}

// A test case is saved per PBI it tests, and each vault reads its own Azure DevOps: the vault owns it when one of its
// PBIs has it (readTestCaseRef then shows those vaults' rows only).
async function testCaseInVaults(db: PowerLoomDb, ref: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const rows = await db
    .select({ id: testCase.adoId })
    .from(testCase)
    .innerJoin(workItem, eq(workItem.adoId, testCase.pbiId))
    .where(and(eq(testCase.adoId, Number(ref.id)), inArray(workItem.vault, [...vaults])))
    .limit(1);

  return rows.length > 0;
}

// A result belongs to its task, else its PBI, else the run that wrote it (an agent session's result has neither).
async function resultInVaults(db: PowerLoomDb, ref: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const owner = sql<string | null>`coalesce((select vault from local_item where id = ${runResult.taskId}), (select vault from work_item where ado_id = ${runResult.pbiId}), ${runOwnerVault(runResult.runId)})`;
  const rows = await db.select({ id: runResult.id }).from(runResult).where(and(eq(runResult.id, Number(ref.id)), inArray(owner, [...vaults]))).limit(1);

  return rows.length > 0;
}

async function flowInVaults(db: PowerLoomDb, record: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const rows = await db.select({ id: flow.id }).from(flow).where(and(eq(flow.id, record.id), inArray(flow.vault, [...vaults]))).limit(1);

  return rows.length > 0;
}

async function scheduleInVaults(db: PowerLoomDb, record: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const rows = await db.select({ id: taskSchedule.id }).from(taskSchedule).where(and(eq(taskSchedule.id, Number(record.id)), inArray(taskSchedule.vault, [...vaults]))).limit(1);

  return rows.length > 0;
}

async function pullRequestInVaults(db: PowerLoomDb, record: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const rows = await db.select({ id: pullRequest.id }).from(pullRequest).where(and(eq(pullRequest.id, Number(record.id)), inArray(pullRequest.vault, [...vaults]))).limit(1);

  return rows.length > 0;
}

// A review comment is its pull request's.
async function commentInVaults(db: PowerLoomDb, record: OwnedRecord, vaults: readonly string[]): Promise<boolean> {
  const rows = await db
    .select({ id: reviewComment.id })
    .from(reviewComment)
    .innerJoin(pullRequest, eq(pullRequest.id, reviewComment.prId))
    .where(and(eq(reviewComment.id, record.id), inArray(pullRequest.vault, [...vaults])))
    .limit(1);

  return rows.length > 0;
}

// A run belongs to its task, else its PBI, else the pull request it reviewed; an agent session (a worker's sub-run, with
// neither) to the run that asked for it. A job's run (the ADO sync) has none.
function runOwnerVault(runId: SQLWrapper): SQL<string | null> {
  return sql<string | null>`(select coalesce(item.vault, pbi.vault, pr.vault, parent_item.vault, parent_pbi.vault)
    from agent_run owned_run
    left join local_item item on item.id = owned_run.item_id
    left join work_item pbi on pbi.ado_id = owned_run.pbi_id
    left join code_review_version review on review.run_id = owned_run.id
    left join pull_request pr on pr.id = review.pr_id
    left join agent_run parent on parent.id = owned_run.parent_run_id
    left join local_item parent_item on parent_item.id = parent.item_id
    left join work_item parent_pbi on parent_pbi.ado_id = parent.pbi_id
    where owned_run.id = ${runId})`;
}
