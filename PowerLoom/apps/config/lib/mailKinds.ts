// The kinds of mailbox PowerLoom connects (plan AD), as the API spells them, with the block of Integrations → Mail each one has.
export const MAIL_BLOCKS = [
  { kind: "gmail", title: "Google (Gmail)" },
  { kind: "microsoft365", title: "Microsoft (Outlook / 365)" },
  { kind: "imap", title: "IMAP" },
] as const;

export type MailKind = (typeof MAIL_BLOCKS)[number]["kind"];

// Gmail and Microsoft 365 sign in with an OAuth app of this install; IMAP has the server and an app password instead.
export function isOAuthKind(kind: string): boolean {
  return kind !== "imap";
}

// A Gmail mailbox signs in with the vault's Google account client: it can be added only once that client is set up.
export function canAddMailbox(kind: string, hasGoogleClient: boolean): boolean {
  return kind !== "gmail" || hasGoogleClient;
}
