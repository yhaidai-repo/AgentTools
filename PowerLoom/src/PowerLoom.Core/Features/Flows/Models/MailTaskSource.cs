namespace PowerLoom.Features.Flows.Models;

// The stored mail (`mail_message`: mailbox and the provider's message id) a New mail task was made from, kept in the task's `data.mail`.
public sealed record MailTaskSource(string MailboxId, string MessageId);
