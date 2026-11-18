import { createPowerLoomClient, problemDetail } from "@powerloom/client";
import type { Outcome } from "@powerloom/core";

// Notes an agent saved on a linked page become an attachment of the PBI through PowerLoom's upload endpoint (origin "agent"): the
// endpoint converts and stores them, the runner writes nothing itself. Returns the attachment's ref (`ATT-<id>`).
export async function saveAgentNote(powerloomUrl: string, adoId: number, sourceUrl: string, file: { fileName: string; contentType: string; bytes: Buffer }, fetcher?: typeof fetch): Promise<Outcome<string>> {
  const form = new FormData();

  form.append("files", new Blob([new Uint8Array(file.bytes)], { type: file.contentType }), file.fileName);
  form.append("sourceUrl", sourceUrl);
  form.append("origin", "agent");

  const { data, error, response } = await createPowerLoomClient(powerloomUrl, fetcher).POST("/api/pbis/{adoId}/attachments", { params: { path: { adoId } }, body: form as never, bodySerializer: (body) => body as unknown as FormData });

  return data ? { ok: true, value: data.refs[0] } : { ok: false, error: problemDetail(error, response) };
}
