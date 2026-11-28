using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Replies.Models;

// Where the reply to a mail task goes: from the mailbox that received the mail, to its one From address, under its thread
// (`InReplyTo` is null for a mail without a Message-Id). `MailId` is the stored mail (`mail_message`), `Subject` the mail's on one line.
public sealed record MailReplyTarget(string Vault, long MailId, MailboxConnection Mailbox, string To, string Subject, string? InReplyTo);
