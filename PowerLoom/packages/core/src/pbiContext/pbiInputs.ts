import { answerTextOf, formTextOf } from "../answerForms/itemForms";
import { attachmentRef } from "../attachmentIds";
import { attachment, localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, gt, inArray, or, sql, type SQL } from "drizzle-orm";
import type { AttachmentSummary } from "../models/AttachmentSummary";
import type { ExistingItem } from "../models/ExistingItem";
import type { PbiInputs } from "../models/PbiInputs";
import { REJECTED_BY_USER } from "../tasks/itemStatusLabel";
import { itemAndBelow, LOCAL_ITEMS } from "../work/itemChain";

export const LISTED_KINDS = ["question", "human", "research"] as const;

// A finding is listed only when it asks for a form, so the next run reads the answers.
const findingWithForm = and(eq(localItem.kind, "finding"), sql`${localItem.data} ? 'form'`);

export async function loadPbiInputs(db: PowerLoomDb, adoId: number): Promise<PbiInputs> {
  const attachments = await loadAttachments(db, eq(attachment.pbiId, adoId));

  return { attachments, items: await loadItems(db, eq(localItem.pbiId, adoId), attachments) };
}

// The same for work without a PBI: what the task and the tasks under it (the questions and tasks its agents created) have.
export async function loadTaskTreeInputs(db: PowerLoomDb, rootId: string): Promise<PbiInputs> {
  const tree = itemAndBelow(LOCAL_ITEMS, rootId);
  const attachments = await loadAttachments(db, inArray(attachment.itemId, tree));

  return { attachments, items: await loadItems(db, inArray(localItem.id, tree), attachments) };
}

// A task's own files (for a task without a PBI, the only files its agent has); with `since`, only those attached after it.
export function loadTaskAttachments(db: PowerLoomDb, itemId: string, since?: Date): Promise<AttachmentSummary[]> {
  const ofTask = eq(attachment.itemId, itemId);

  return loadAttachments(db, since ? and(ofTask, gt(attachment.createdAt, since))! : ofTask);
}

export function attachmentsBlock(attachments: AttachmentSummary[]): string {
  if (attachments.length === 0) {
    return "<attachments>none</attachments>";
  }

  const lines = attachments.map((entry) => `- ${entry.id} ${entry.fileName}${describe(entry)}`);

  return ["<attachments>", "Uploaded by the user. Read them with read_attachment.", ...lines, "</attachments>"].join("\n");
}

// Every question and task the PBI has, so a rerun or a later agent never asks or creates the same again
// (user decision 2026-10-01); the tools also reject near-identical text.
export function itemsBlock(items: ExistingItem[], owner = "PBI"): string {
  if (items.length === 0) {
    return "<existing-items>none</existing-items>";
  }

  const header = `Questions and tasks this ${owner} already has. Never create one of these again, also not reworded: refer to its id. Answers are the team's decisions.`;

  return ["<existing-items>", header, ...items.map(itemLine), "</existing-items>"].join("\n");
}

function itemLine(item: ExistingItem): string {
  const status = statusText(item.status);

  return `- ${item.id} (${item.kind}, ${status}): ${item.text}${formPart(item)}${answerPart(item)}`;
}

function statusText(status: string): string {
  if (status === "deleted") {
    return "deleted by the user: never create it again";
  }

  return status === "dismissed" ? REJECTED_BY_USER : status;
}

// A form the person has yet to fill in, so a later agent knows what the item asks for.
function formPart(item: ExistingItem): string {
  return item.form ? `\n  Form:\n${indent(item.form)}` : "";
}

// The person's answer: `label → value` per field of a form, else the text; files they attached come with it.
function answerPart(item: ExistingItem): string {
  const files = item.attachmentIds.length > 0 ? ` (see ${item.attachmentIds.join(", ")})` : "";

  if (item.answers) {
    return `\n  Answer:\n${indent(item.answers)}${files}`;
  }

  return item.resolution || files ? `\n  Answer: ${item.resolution ?? "-"}${files}` : "";
}

function indent(lines: string): string {
  return lines.split("\n").map((line) => `    ${line}`).join("\n");
}

async function loadAttachments(db: PowerLoomDb, owner: SQL): Promise<AttachmentSummary[]> {
  const rows = await db
    .select({ id: attachment.id, fileName: attachment.fileName, sourceUrl: attachment.sourceUrl, itemId: attachment.itemId, textChars: sql<number | null>`length(${attachment.text})` })
    .from(attachment)
    .where(owner)
    .orderBy(attachment.id);

  return rows.map((row) => ({ ...row, id: attachmentRef(row.id) }));
}

async function loadItems(db: PowerLoomDb, owner: SQL, attachments: AttachmentSummary[]): Promise<ExistingItem[]> {
  const rows = await db
    .select({ id: localItem.id, kind: localItem.kind, status: localItem.status, title: localItem.title, body: localItem.body, resolution: localItem.resolution, data: localItem.data })
    .from(localItem)
    .where(and(owner, or(inArray(localItem.kind, [...LISTED_KINDS]), findingWithForm)))
    .orderBy(localItem.id);

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    text: row.body ?? row.title,
    resolution: row.resolution,
    answers: answerTextOf(row.data),
    form: row.status === "open" ? formTextOf(row.data) : null,
    attachmentIds: attachments.filter((entry) => entry.itemId === row.id).map((entry) => entry.id),
  }));
}

function describe(entry: AttachmentSummary): string {
  const parts = [
    entry.sourceUrl ? `content of ${entry.sourceUrl}` : null,
    entry.itemId ? `for ${entry.itemId}` : null,
    entry.textChars === null ? "no text" : `${entry.textChars} chars`,
  ];

  return ` (${parts.filter(Boolean).join("; ")})`;
}
