using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// The approved reports whose reply was meant, never went out and isn't going out now: they take a reply, or are dismissed. One
// approved without a reply is not among them.
public static class ReplyDueFilter
{
    public static IQueryable<ReceivedProblemReport> WhereReplyDue(this IQueryable<ReceivedProblemReport> reports, DateTime now)
    {
        var abandonedBefore = now - ReportReplyDelivery.ClaimKept;

        return reports.Where(report => report.Status == ReceivedProblemReport.ApprovedStatus && report.RepliedAt == null && report.ReplySkippedAt == null && (report.ReplySendingAt == null || report.ReplySendingAt < abandonedBefore));
    }
}
