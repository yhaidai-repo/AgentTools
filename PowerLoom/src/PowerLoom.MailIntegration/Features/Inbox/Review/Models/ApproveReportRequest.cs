namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// The author's one approval: the record to write, and the reply to mail (none when empty).
public sealed record ApproveReportRequest(ReportProposal? Record, string? Reply = null);
