namespace PowerLoom.MailIntegration.Features.Senders.Models;

public sealed record SetMailDefaultRequest(string? Vault, string? MailboxId);
