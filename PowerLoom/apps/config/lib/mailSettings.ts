import type { components, PowerLoomClient } from "@powerloom/client";
import { powerloom } from "@/lib/powerloom";

export type MailValues = components["schemas"]["MailSummary"];
export type MailboxValues = components["schemas"]["MailboxSummary"];

// Integrations → Mail of a vault (the OAuth apps and the connected mailboxes, never a secret); null while PowerLoom isn't reachable (it
// is also read in every page's layout, which must not fail with it).
export async function loadMail(vault: string, client: PowerLoomClient = powerloom): Promise<MailValues | null> {
  try {
    const { data } = await client.GET("/api/vaults/{vault}/mail", { params: { path: { vault } } });

    return data ?? null;
  } catch {
    return null;
  }
}
