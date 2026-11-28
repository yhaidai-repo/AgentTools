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

export type LinkJobValues = components["schemas"]["LinkJobSummary"];

// Sync → PBIs from meeting mails; null while PowerLoom isn't reachable, so the form is never shown empty over the saved job.
export async function loadLinkJob(vault: string, client: PowerLoomClient = powerloom): Promise<LinkJobValues | null> {
  try {
    const { data } = await client.GET("/api/vaults/{vault}/mail/link-job", { params: { path: { vault } } });

    return data ?? null;
  } catch {
    return null;
  }
}

export type TrustedValues = components["schemas"]["TrustedAddressesSummary"];
export type SendersValues = components["schemas"]["MailSendersSummary"];

// The whole PowerLoom's trusted addresses and report address; null while PowerLoom isn't reachable, so the form is never shown empty over the real list.
export async function loadTrusted(client: PowerLoomClient = powerloom): Promise<TrustedValues | null> {
  try {
    const { data } = await client.GET("/api/mail/trusted");

    return data ?? null;
  } catch {
    return null;
  }
}

// The mailboxes that can send, the default and whether a choice is needed; null while PowerLoom isn't reachable.
export async function loadSenders(client: PowerLoomClient = powerloom): Promise<SendersValues | null> {
  try {
    const { data } = await client.GET("/api/mail/senders");

    return data ?? null;
  } catch {
    return null;
  }
}
