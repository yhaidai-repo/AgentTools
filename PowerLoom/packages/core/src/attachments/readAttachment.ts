import { attachment, type PowerLoomDb } from "@powerloom/db";
import { and, eq } from "drizzle-orm";
import { parseAttachmentRef } from "../attachmentIds";
import { noTextAnswer } from "../attachmentKind";
import type { AttachmentOwner } from "../models/AttachmentOwner";
import type { Outcome } from "../models/Outcome";
import { textPage } from "../textPages";

/** The owner's upload `ref` as text, one page from `offset`; an upload of anyone else is not found. */
export async function readAttachment(db: PowerLoomDb, owner: AttachmentOwner, ref: string, offset: number): Promise<Outcome<{ text: string }>> {
  const id = parseAttachmentRef(ref);
  const [row] = id === null ? [] : await db.select({ text: attachment.text, fileName: attachment.fileName, sizeBytes: attachment.sizeBytes }).from(attachment).where(and(eq(attachment.id, id), owner.condition));

  if (!row) {
    return { ok: false, error: `No attachment ${ref} on ${owner.name}.` };
  }

  if (row.text === null) {
    return { ok: true, value: { text: noTextAnswer(ref, row.fileName, row.sizeBytes) } };
  }

  return { ok: true, value: { text: textPage(row.text, offset) } };
}
