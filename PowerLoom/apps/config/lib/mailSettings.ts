import type { components, PowerLoomClient } from "@powerloom/client";
import { powerloom } from "@/lib/powerloom";

export type MailValues = components["schemas"]["MailSummary"];
export type MailboxValues = components["schemas"]["MailboxSummary"];

// Integrations → Mail of a vault (the OAuth apps and the connected mailboxes, never a secret); null while PowerLoom isn't reachable.
export async function loadMail(vault: string, client: PowerLoomClient = powerloom): Promise<MailValues | null> {
  const { data } = await client.GET("/api/vaults/{vault}/mail", { params: { path: { vault } } });

  return data ?? null;
}
