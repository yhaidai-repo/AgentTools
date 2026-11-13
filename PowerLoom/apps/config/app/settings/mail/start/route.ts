import { requireVault } from "@/lib/currentVault";
import { signInResponse } from "@/lib/mailSignIn";
import { powerloom } from "@/lib/powerloom";

// The Sign in button of a Gmail or Microsoft 365 mailbox posts here (no GET: starting a sign-in changes state).
export async function POST(request: Request) {
  const vault = await requireVault();

  return signInResponse(request, vault, (vaultName, id) => powerloom.POST("/api/vaults/{vault}/mail/mailboxes/{id}/authorize", { params: { path: { vault: vaultName, id } } }));
}
