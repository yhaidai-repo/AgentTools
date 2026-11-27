namespace PowerLoom.MailIntegration.Features.Senders.Models;

// One mailbox PowerLoom's own mail can go from.
public sealed record MailSenderRow(string Vault, string MailboxId, string Name, string Kind, string Account);
