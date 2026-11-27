namespace PowerLoom.MailIntegration.Features.Senders.Models;

// Every mailbox that can send and the one PowerLoom's own mail goes from. `Default` is null with no such mailbox, or with several and
// none chosen (`NeedsChoice`).
public sealed record MailSendersSummary(MailSenderRow? Default, bool NeedsChoice, IReadOnlyList<MailSenderRow> Senders);
