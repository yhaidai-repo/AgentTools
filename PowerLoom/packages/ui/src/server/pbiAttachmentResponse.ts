import { attachment, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq } from "drizzle-orm";

// Downloads the original upload of a PBI's attachment. A PBI of another vault is not found, as on its page.
// Shared by every app's PBI page.
export async function pbiAttachmentResponse(db: PowerLoomDb, vault: string | null, adoId: number, attachmentId: number): Promise<Response> {
  const isFound = vault !== null && Number.isInteger(adoId) && Number.isInteger(attachmentId) && (await isPbiOfVault(db, vault, adoId));
  const [row] = isFound ? await db.select().from(attachment).where(and(eq(attachment.id, attachmentId), eq(attachment.pbiId, adoId))) : [];

  if (!row) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(new Uint8Array(row.content), {
    headers: {
      "Content-Type": row.contentType,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.fileName)}`,
    },
  });
}

async function isPbiOfVault(db: PowerLoomDb, vault: string, adoId: number): Promise<boolean> {
  const [pbi] = await db.select({ adoId: workItem.adoId }).from(workItem).where(and(eq(workItem.adoId, adoId), eq(workItem.vault, vault)));

  return pbi !== undefined;
}
