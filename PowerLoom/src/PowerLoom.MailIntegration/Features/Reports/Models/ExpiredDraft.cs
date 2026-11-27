namespace PowerLoom.MailIntegration.Features.Reports.Models;

// An unsent draft past its time, with the size its text and files take.
public sealed record ExpiredDraft(Guid Id, DateTime CreatedAt, long Bytes);
