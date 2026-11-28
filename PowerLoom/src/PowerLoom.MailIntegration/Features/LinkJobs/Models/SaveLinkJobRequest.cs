namespace PowerLoom.MailIntegration.Features.LinkJobs.Models;

// The whole link job replaces the saved one: `MailboxId` the vault's mailbox it reads (null = off); `Subjects` contained in a mail's
// subject, any case (null or empty = no mail matches).
public sealed record SaveLinkJobRequest(string? MailboxId, IReadOnlyList<string>? Subjects);
