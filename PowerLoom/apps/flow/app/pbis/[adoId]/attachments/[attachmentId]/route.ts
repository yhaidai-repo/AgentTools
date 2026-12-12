import { pbiAttachmentResponse } from "@powerloom/ui/server";
import { currentVault } from "@/lib/currentVault";
import { getDb } from "@/lib/db";

// Downloads the original upload.
export async function GET(_request: Request, { params }: { params: Promise<{ adoId: string; attachmentId: string }> }) {
  const { adoId, attachmentId } = await params;

  return pbiAttachmentResponse(getDb(), await currentVault(), Number(adoId), Number(attachmentId));
}
