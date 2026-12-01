import type { AdminMailNotice } from "@powerloom/core";

const GMAIL_INBOX = "https://mail.google.com/mail/u/0/#inbox";
const GMAIL_SEARCH = "https://mail.google.com/mail/u/0/#search/rfc822msgid:";
const MICROSOFT_365_INBOX = "https://outlook.office.com/mail/";

// Where the Open inbox button goes: Gmail finds the mail by its Message-ID, Microsoft 365 opens its mail page, and any other IMAP
// server has no web address PowerLoom knows, so there is no button (null).
export function inboxUrl(notice: Pick<AdminMailNotice, "inboxKind" | "internetMessageId">): string | null {
  switch (notice.inboxKind) {
    case "gmail":
      return notice.internetMessageId ? `${GMAIL_SEARCH}${encodeURIComponent(notice.internetMessageId)}` : GMAIL_INBOX;
    case "microsoft365":
      return MICROSOFT_365_INBOX;
    default:
      return null;
  }
}
