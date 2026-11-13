import type { MailboxValues } from "@/lib/mailSettings";

// A mailbox the sync can't read, or one that gave up on mails: what Configuration marks amber.
export function mailboxHasProblem(mailbox: MailboxValues): boolean {
  return !mailbox.isConnected || !!mailbox.lastError || mailbox.parked > 0;
}
