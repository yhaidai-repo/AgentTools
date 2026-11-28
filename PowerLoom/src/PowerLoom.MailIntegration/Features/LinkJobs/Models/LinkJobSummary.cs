namespace PowerLoom.MailIntegration.Features.LinkJobs.Models;

// The vault's link job as saved: `MailboxId` null = off; an id that no mailbox of the vault has any more = off too.
public sealed record LinkJobSummary(string? MailboxId, IReadOnlyList<string> Subjects);
