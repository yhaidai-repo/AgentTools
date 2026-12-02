import { attachment, testCase, vaultCapture, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { attachmentRef } from "../attachmentIds";
import { noTextAnswer } from "../attachmentKind";
import type { ParsedRef } from "../models/ParsedRef";
import type { RefScope } from "../models/RefScope";
import { refJson } from "./refJson";
import { pbisOfVault } from "./refOwnership";

// DRAFT-<n>: a vault draft.
export async function readDraftRef(db: PowerLoomDb, _backlogMount: string, ref: ParsedRef): Promise<string | null> {
  const [draft] = await db.select().from(vaultCapture).where(eq(vaultCapture.id, Number(ref.id)));

  return draft ? refJson(draft) : null;
}

// ATT-<n>: the whole text; a chat reads it at once (agents page through long ones with read_attachment).
export async function readAttachmentRef(db: PowerLoomDb, _backlogMount: string, ref: ParsedRef): Promise<string | null> {
  const id = Number(ref.id);
  const [file] = await db.select({ fileName: attachment.fileName, text: attachment.text, sizeBytes: attachment.sizeBytes }).from(attachment).where(eq(attachment.id, id));

  if (!file) {
    return null;
  }

  return file.text ?? noTextAnswer(attachmentRef(id), file.fileName, file.sizeBytes);
}

// TC-<id>: a case that tests several PBIs has a row per PBI; the latest read is shown, with every PBI it tests. A caller
// in a vault sees that vault's rows only: another vault reads its own Azure DevOps, where the id can be another case.
export async function readTestCaseRef(db: PowerLoomDb, _backlogMount: string, ref: ParsedRef, scope: RefScope): Promise<string | null> {
  const adoId = Number(ref.id);
  const ofScope = scope.vault === undefined ? undefined : inArray(testCase.pbiId, pbisOfVault(db, scope.vault));
  const rows = await db.select().from(testCase).where(and(eq(testCase.adoId, adoId), ofScope)).orderBy(desc(testCase.fetchedAt));
  const [latest] = rows;

  if (!latest) {
    return null;
  }

  const header = [
    `# TC-${adoId}: ${latest.title}`,
    `State: ${latest.state} · Priority: ${latest.priority ?? "-"} · ADO rev ${latest.rev} · read ${latest.fetchedAt.toISOString().slice(0, 10)}`,
    `Tests: ${rows.map((row) => `PBI-${row.pbiId}`).join(", ")}`,
  ];
  const parameters = latest.parameters ? ["## Parameters", latest.parameters] : [];

  return [...header, "## Steps", latest.stepsMd, ...parameters].join("\n\n");
}
