import { agentRun, attachment, flowExecution, localItem, runResult, testCase, vaultCapture, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { ParsedRef } from "../models/ParsedRef";
import type { RefFamily } from "../models/RefFamily";
import { executionRef } from "./refNames";

type OwnershipCheck = (db: PowerLoomDb, ref: ParsedRef, vault: string) => Promise<boolean>;

// Whether a vault owns what each reference family names (report PR-01a236c5): a chat session or an agent run reads only
// its own vault's references. Each check asks the database for the one row in that vault; a reference that is missing,
// another vault's, or whose owner can't be established any more answers false.
const OWNERSHIP: Record<RefFamily, OwnershipCheck> = {
  PBI: pbiInVault,
  TASK: taskInVault,
  RUN: runInVault,
  FX: executionInVault,
  ATT: attachmentInVault,
  // readFactRef reads the registers of the session's vault only, so a fact it finds is always that vault's.
  FACT: async () => true,
  // readCaseRef reads the test cases of the session's vault only, so a case it finds is always that vault's.
  CASE: async () => true,
  DRAFT: draftInVault,
  TC: testCaseInVault,
  RESULT: resultInVault,
};

export function refInVault(db: PowerLoomDb, ref: ParsedRef, vault: string): Promise<boolean> {
  return OWNERSHIP[ref.family](db, ref, vault);
}

/** The PBIs of a vault, as a subquery for `inArray`. */
export function pbisOfVault(db: PowerLoomDb, vault: string) {
  return db.select({ adoId: workItem.adoId }).from(workItem).where(eq(workItem.vault, vault));
}

async function pbiInVault(db: PowerLoomDb, ref: ParsedRef, vault: string): Promise<boolean> {
  const rows = await db.select({ id: workItem.adoId }).from(workItem).where(and(eq(workItem.adoId, Number(ref.id)), eq(workItem.vault, vault))).limit(1);

  return rows.length > 0;
}

// An item's vault is its PBI's (a database trigger copies it); a TASK version (:plan, :build) is its work owner's, which
// is the task's PBI or its root task, in the same vault.
async function taskInVault(db: PowerLoomDb, ref: ParsedRef, vault: string): Promise<boolean> {
  const rows = await db.select({ id: localItem.id }).from(localItem).where(and(eq(localItem.id, ref.id), eq(localItem.vault, vault))).limit(1);

  return rows.length > 0;
}

async function runInVault(db: PowerLoomDb, ref: ParsedRef, vault: string): Promise<boolean> {
  const rows = await db.select({ id: agentRun.id }).from(agentRun).where(and(eq(agentRun.id, Number(ref.id)), eq(runOwnerVault(agentRun.id), vault))).limit(1);

  return rows.length > 0;
}

async function executionInVault(db: PowerLoomDb, ref: ParsedRef, vault: string): Promise<boolean> {
  const rows = await db.select({ id: flowExecution.id }).from(flowExecution).where(and(eq(flowExecution.id, executionRef(ref.id)), eq(flowExecution.vault, vault))).limit(1);

  return rows.length > 0;
}

// An upload belongs to its PBI, else to the task it is attached to (the order refFile locates it in).
async function attachmentInVault(db: PowerLoomDb, ref: ParsedRef, vault: string): Promise<boolean> {
  const owner = sql<string | null>`coalesce(${workItem.vault}, ${localItem.vault})`;
  const rows = await db
    .select({ id: attachment.id })
    .from(attachment)
    .leftJoin(workItem, eq(workItem.adoId, attachment.pbiId))
    .leftJoin(localItem, eq(localItem.id, attachment.itemId))
    .where(and(eq(attachment.id, Number(ref.id)), eq(owner, vault)))
    .limit(1);

  return rows.length > 0;
}

async function draftInVault(db: PowerLoomDb, ref: ParsedRef, vault: string): Promise<boolean> {
  const rows = await db
    .select({ id: vaultCapture.id })
    .from(vaultCapture)
    .innerJoin(workItem, eq(workItem.adoId, vaultCapture.pbiId))
    .where(and(eq(vaultCapture.id, Number(ref.id)), eq(workItem.vault, vault)))
    .limit(1);

  return rows.length > 0;
}

// A test case is saved per PBI it tests, and each vault reads its own Azure DevOps: the vault owns it when one of its
// PBIs has it (readTestCaseRef then shows that vault's rows only).
async function testCaseInVault(db: PowerLoomDb, ref: ParsedRef, vault: string): Promise<boolean> {
  const rows = await db
    .select({ id: testCase.adoId })
    .from(testCase)
    .innerJoin(workItem, eq(workItem.adoId, testCase.pbiId))
    .where(and(eq(testCase.adoId, Number(ref.id)), eq(workItem.vault, vault)))
    .limit(1);

  return rows.length > 0;
}

// A result belongs to its task, else its PBI, else the run that wrote it (an agent session's result has neither).
async function resultInVault(db: PowerLoomDb, ref: ParsedRef, vault: string): Promise<boolean> {
  const owner = sql<string | null>`coalesce((select vault from local_item where id = ${runResult.taskId}), (select vault from work_item where ado_id = ${runResult.pbiId}), ${runOwnerVault(runResult.runId)})`;
  const rows = await db.select({ id: runResult.id }).from(runResult).where(and(eq(runResult.id, Number(ref.id)), eq(owner, vault))).limit(1);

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
