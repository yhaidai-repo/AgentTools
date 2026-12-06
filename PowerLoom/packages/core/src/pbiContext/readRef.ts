import type { PowerLoomDb } from "@powerloom/db";
import type { Outcome } from "../models/Outcome";
import type { ParsedRef } from "../models/ParsedRef";
import type { RefFamily } from "../models/RefFamily";
import type { RefScope } from "../models/RefScope";
import { readExecutionRef } from "./readExecutionRef";
import { readCaseRef } from "./readCaseRef";
import { readFactRef } from "./readFactRef";
import { readPbiRef } from "./readPbiRef";
import { readResultRef, readRunRef } from "./readRunRef";
import { readAttachmentRef, readDraftRef, readTestCaseRef } from "./readSavedRefs";
import { readTaskRef } from "./readTaskRef";
import { refInVaults } from "./refOwnership";
import { parseRef } from "./refParser";

const READERS: Record<RefFamily, (db: PowerLoomDb, backlogMount: string, ref: ParsedRef, scope: RefScope) => Promise<string | null>> = {
  PBI: readPbiRef,
  TASK: readTaskRef,
  RUN: readRunRef,
  FX: readExecutionRef,
  ATT: readAttachmentRef,
  FACT: readFactRef,
  CASE: readCaseRef,
  DRAFT: readDraftRef,
  TC: readTestCaseRef,
  RESULT: readResultRef,
};

// Any reference, in full: a PBI's context or one of its versions, a task (or any item) or its work's plan or build, a run
// and its result, a flow execution, an upload's text, a project's fact, a repo's saved test case, a vault draft or an Azure DevOps test case.
// Another vault's reference answers exactly as a missing one, so a caller learns nothing about it.
export async function readRef(db: PowerLoomDb, backlogMount: string, ref: string, scope: RefScope = {}): Promise<Outcome<string>> {
  const parsed = parseRef(ref);
  const readable = parsed !== null && (await isInScope(db, parsed, scope));
  const text = readable ? await READERS[parsed.family](db, backlogMount, parsed, scope) : null;

  return text === null ? notFound(ref.trim()) : { ok: true, value: text };
}

// A caller with no vaults (the person on the web) reads every vault.
function isInScope(db: PowerLoomDb, ref: ParsedRef, scope: RefScope): Promise<boolean> {
  return scope.vaults === undefined ? Promise.resolve(true) : refInVaults(db, ref, scope.vaults);
}

function notFound(ref: string): Outcome<string> {
  return { ok: false, error: `Nothing found for ${ref}. Use a reference exactly as a PBI context lists it.` };
}
