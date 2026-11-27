namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// The project the records of approved problem reports go to.
public sealed record SaveRecordSettingsRequest(string? Project);
