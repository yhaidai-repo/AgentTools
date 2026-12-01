import { loadNotifications } from "@powerloom/client";
import { currentVault } from "@/lib/currentVault";
import { powerloom } from "@/lib/powerloom";

// The mail card polls this; `notices` is null while PowerLoom restarts or no vault is configured. Dismiss is a server action.
export async function GET() {
  const vault = await currentVault();

  return Response.json({ notices: vault ? await loadNotifications(powerloom, vault) : null }, { headers: { "Cache-Control": "no-store" } });
}
