import type { MailTriggerFilter } from "@powerloom/db/src/models/FlowTrigger";
import type { MailboxChoice } from "@/models/MailboxChoice";

export const REMOVED_MAILBOX_LABEL = "Removed mailbox";

/** The picker's mailboxes, plus the one the filter names when it is not connected any more: the select then shows it instead of "Any". */
export function mailboxOptions(mailboxes: readonly MailboxChoice[], chosen: string): readonly MailboxChoice[] {
  return chosen === "" || mailboxes.some((mailbox) => mailbox.id === chosen) ? mailboxes : [...mailboxes, { id: chosen, name: REMOVED_MAILBOX_LABEL }];
}

/** The filter names a mailbox that is gone: no mail can match it, so the flow never starts. Unknown (`mailboxes` null: they could not be read) is not removed. */
export function isMailboxRemoved(filter: MailTriggerFilter | null, mailboxes: readonly MailboxChoice[] | null): boolean {
  const chosen = filter?.mailbox?.trim() ?? "";

  return mailboxes !== null && chosen !== "" && !mailboxes.some((mailbox) => mailbox.id === chosen);
}

/** A New mail flow needs a sender or a subject (PowerLoom refuses a save without one): said before the save, not after it. */
export function filterHint(filter: MailTriggerFilter | null): string | null {
  const hasCondition = (filter?.sender?.trim() ?? "") !== "" || (filter?.subject?.trim() ?? "") !== "";

  return hasCondition ? null : "Needs a sender or a subject.";
}
