import { powerloom } from "@/lib/powerloom";

// A file of a received report, outside content: PowerLoom's answer is passed on as it is (type and bytes) but always as an
// attachment, so the browser saves it and never renders it.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const { id, fileId } = await params;
  const { response } = await powerloom.GET("/api/problem-reports/received/{id}/files/{fileId}", { params: { path: { id, fileId } }, parseAs: "stream", cache: "no-store" });

  if (!response.ok) {
    return new Response("File not found.", { status: response.status });
  }

  return new Response(response.body, { headers: downloadHeaders(response) });
}

function downloadHeaders(response: Response): Headers {
  const headers = new Headers();

  headers.set("Content-Type", response.headers.get("Content-Type") ?? "application/octet-stream");
  headers.set("Content-Disposition", dispositionOf(response));
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", "no-store");

  return headers;
}

// The backend names the file; its disposition is kept when it is an attachment, otherwise a plain attachment is sent.
function dispositionOf(response: Response): string {
  const given = response.headers.get("Content-Disposition") ?? "";

  return given.toLowerCase().startsWith("attachment") ? given : "attachment";
}
