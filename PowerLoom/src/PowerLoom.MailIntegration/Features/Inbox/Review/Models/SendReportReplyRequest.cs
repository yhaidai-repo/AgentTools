namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// The reply to send for an approved report whose reply wasn't sent.
public sealed record SendReportReplyRequest(string? Reply);
