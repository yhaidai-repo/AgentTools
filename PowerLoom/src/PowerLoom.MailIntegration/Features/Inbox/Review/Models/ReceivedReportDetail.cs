namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// One received report as the author reviews it. A refused mail has a reason and no report.
public sealed record ReceivedReportDetail(
    Guid Id,
    string Reference,
    string Sender,
    string Subject,
    string Status,
    DateTime ReceivedAt,
    string? Reason,
    ReceivedReportFields? Report,
    IReadOnlyList<ReceivedReportFileSummary> Files,
    ReportProposal? Proposal,
    string? ReplyText,
    string? TaskId,
    string? RecordRef,
    DateTime? RepliedAt,
    DateTime? ReplySkippedAt);
