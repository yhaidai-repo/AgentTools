import { loadUpdateStatus } from "@powerloom/client";
import { powerloom } from "@/lib/powerloom";

// The update popup polls this; `status` is null while PowerLoom restarts. Requesting an update is a server action.
export async function GET() {
  return Response.json({ status: await loadUpdateStatus(powerloom) }, { headers: { "Cache-Control": "no-store" } });
}
