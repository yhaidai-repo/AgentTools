import { attachment } from "@powerloom/db";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";

// Downloads the original upload of a task without a PBI; a PBI's files download under the PBI.
export async function GET(_request: Request, { params }: { params: Promise<{ itemId: string; attachmentId: string }> }) {
  const { itemId, attachmentId } = await params;
  const [row] = await getDb()
    .select()
    .from(attachment)
    .where(and(eq(attachment.id, Number(attachmentId)), eq(attachment.itemId, decodeURIComponent(itemId)), isNull(attachment.pbiId)));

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
