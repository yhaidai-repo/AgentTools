import { parseAttachmentRef } from "@powerloom/core";
import { attachment, type PowerLoomDb } from "@powerloom/db";
import { MAX_COPIED_FILE_BYTES } from "@powerloom/sandbox";
import { and, eq, or, type SQL } from "drizzle-orm";
import type { AttachmentFetch, AttachmentSource } from "./models/AttachmentSource";

/** The attachments a run may read, as bytes for the sandbox: those of its PBI and those of its own task, the two sets read_attachment opens (a task without a PBI reads its
 *  own files only, user decision 2026-11-06). Any other id is "not found", whoever else's it is. The bytes are read only for a file within the size cap. */
export function createAttachmentSource(db: PowerLoomDb, scope: { pbiId: number | null; itemId: string | null }): AttachmentSource {
  const conditions = [scope.pbiId === null ? null : eq(attachment.pbiId, scope.pbiId), scope.itemId === null ? null : eq(attachment.itemId, scope.itemId)].filter((condition): condition is SQL => condition !== null);

  return { fetch: (ref) => fetchAttachment(db, conditions, ref) };
}

async function fetchAttachment(db: PowerLoomDb, conditions: SQL[], ref: string): Promise<AttachmentFetch> {
  const id = parseAttachmentRef(ref);
  const owner = conditions.length > 0 ? or(...conditions) : undefined;
  const [row] = id === null || owner === undefined ? [] : await db.select({ fileName: attachment.fileName, sizeBytes: attachment.sizeBytes }).from(attachment).where(and(eq(attachment.id, id), owner));

  if (id === null || !row) {
    return { ok: false, message: `No attachment ${ref} on this run's PBI or task. The ones you can read are listed in <attachments>.` };
  }

  if (row.sizeBytes > MAX_COPIED_FILE_BYTES) {
    return { ok: false, message: `${ref} (${row.fileName}) is ${row.sizeBytes} bytes, over the ${MAX_COPIED_FILE_BYTES / 1024 / 1024} MB that may be copied into a sandbox.` };
  }

  const [content] = await db.select({ bytes: attachment.content }).from(attachment).where(eq(attachment.id, id));

  return content ? { ok: true, file: { id, fileName: row.fileName, bytes: Buffer.from(content.bytes) } } : { ok: false, message: `${ref} has no content.` };
}
