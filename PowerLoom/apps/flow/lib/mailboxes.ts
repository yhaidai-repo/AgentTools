import type { MailboxChoice } from "@/models/MailboxChoice";
import { powerloom } from "./powerloom";

// The vault's connected mailboxes for the New mail filter's picker (PowerLoom's mail summary: names and ids, never a secret); null when
// PowerLoom can't be asked, so a filter's mailbox is not called removed on a guess.
export async function listMailboxChoices(vault: string): Promise<MailboxChoice[] | null> {
  const { data } = await powerloom.GET("/api/vaults/{vault}/mail", { params: { path: { vault } } });

  return data ? data.mailboxes.map((mailbox) => ({ id: mailbox.id, name: mailbox.name })) : null;
}
