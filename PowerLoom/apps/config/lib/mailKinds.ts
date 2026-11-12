// The kinds of mailbox PowerLoom connects (plan AD), as the API spells them, and how the page names them.
export const MAIL_KINDS = [
  { value: "gmail", label: "Gmail" },
  { value: "microsoft365", label: "Microsoft 365" },
  { value: "imap", label: "IMAP" },
] as const;

export type MailKind = (typeof MAIL_KINDS)[number]["value"];

export function mailKindLabel(kind: string): string {
  return MAIL_KINDS.find((entry) => entry.value === kind)?.label ?? kind;
}

export function isOAuthKind(kind: string): boolean {
  return kind !== "imap";
}
