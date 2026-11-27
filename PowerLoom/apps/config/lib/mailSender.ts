export interface SenderChoice {
  vault: string;
  mailboxId: string;
}

// A picker value is the sender's vault and mailbox id as JSON (a vault or mailbox id may hold any character).
export function senderValue(sender: SenderChoice): string {
  return JSON.stringify([sender.vault, sender.mailboxId]);
}

export function senderChoice(value: string): SenderChoice | null {
  try {
    const [vault, mailboxId] = JSON.parse(value) as [string, string];

    return vault && mailboxId ? { vault, mailboxId } : null;
  } catch {
    return null;
  }
}
