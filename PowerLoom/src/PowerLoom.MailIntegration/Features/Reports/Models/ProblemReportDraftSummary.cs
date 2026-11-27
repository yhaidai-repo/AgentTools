namespace PowerLoom.MailIntegration.Features.Reports.Models;

// The mail exactly as sending the draft would send it, and until when it can be sent.
public sealed record ProblemReportDraftSummary(Guid Id, string To, string Subject, string Text, IReadOnlyList<ProblemReportFileSummary> Files, DateTime ExpiresAt);
