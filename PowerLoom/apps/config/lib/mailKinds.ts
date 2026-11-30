// The kinds of mailbox PowerLoom connects (plan AD), as the API spells them. Gmail's mailboxes are managed in the Google block of
// Integrations; Integrations → Mail has a block for each of these.
export const MAIL_BLOCKS = [
  { kind: "microsoft365", title: "Microsoft (Outlook / 365)" },
  { kind: "imap", title: "IMAP" },
] as const;

export type MailKind = "gmail" | (typeof MAIL_BLOCKS)[number]["kind"];

// Gmail and Microsoft 365 sign in with an OAuth app of this install; IMAP has the server and an app password instead.
export function isOAuthKind(kind: string): boolean {
  return kind !== "imap";
}

// A Gmail mailbox signs in with the vault's Google account client: it can be added only once that client is set up.
export function canAddMailbox(kind: string, hasGoogleClient: boolean): boolean {
  return kind !== "gmail" || hasGoogleClient;
}

export function mailboxesOfKind<T extends { kind: string }>(mailboxes: T[], kind: MailKind): T[] {
  return mailboxes.filter((mailbox) => mailbox.kind === kind);
}

// Mail's one line for Gmail, which links to the Google block.
export function gmailSummary(count: number): string {
  if (count === 0) {
    return "Gmail: set up under Google.";
  }

  return `Gmail: ${count} ${count === 1 ? "mailbox" : "mailboxes"}, managed under Google.`;
}
