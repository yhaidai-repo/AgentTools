using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// The author's one approval of a report: the record is written, then the reply mailed. Nothing from a report reaches a
// vault any other way (user decision 2026-11-27).
public sealed class ReportApproval(PowerLoomDbContext db, ReportRecordWriting records, ReportReplies replies, TimeProvider clock)
{
    public async Task<Outcome<ApprovedReport>> ApproveAsync(Guid id, ApproveReportRequest request, CancellationToken cancellation)
    {
        var problem = ReportApprovalRules.ProblemOf(request.Record);

        if (problem is not null)
            return Refused(problem);

        var report = await ClaimAsync(id, cancellation);

        if (!report.Ok)
            return Refused(report.Problem);

        // Not the request's token from here on: a caller who leaves must not leave a claimed report half done.
        var written = await WriteRecordAsync(report.Value, request.Record!);

        if (!written.Ok)
            return Refused(written.Problem);

        return Outcome<ApprovedReport>.Success(await CompleteAsync(report.Value, written.Value, ReplyOf(request)));
    }

    // The status changes before anything is written, and only from the one just read: of two approvals arriving together
    // one gets the report, so there is one record and one reply.
    private async Task<Outcome<ReportToApprove>> ClaimAsync(Guid id, CancellationToken cancellation)
    {
        var report = await db.Set<ReceivedProblemReport>()
            .Where(row => row.Id == id)
            .Select(row => new ReportToApprove(row.Id, row.Status, row.Sender, row.Subject, row.MessageId, db.LocalItems.Where(task => task.Id == row.TaskId).Select(task => task.Vault).FirstOrDefault()))
            .SingleOrDefaultAsync(cancellation);

        if (report is null)
            return Outcome<ReportToApprove>.Failure(ReceivedReportQueries.NoReport(id));

        if (report.Status is not (ReceivedProblemReport.ReceivedStatus or ReceivedProblemReport.ProposedStatus))
            return Outcome<ReportToApprove>.Failure(Problem.Conflict($"This report is {report.Status}: only a received or proposed report is approved."));

        if (await MoveAsync(id, report.Status, ReceivedProblemReport.ApprovedStatus, cancellation) == 0)
            return Outcome<ReportToApprove>.Failure(Problem.Conflict("This report changed meanwhile: reload it and try again."));

        return Outcome<ReportToApprove>.Success(report);
    }

    // A record that wasn't written gives the report back, to be approved again.
    private async Task<Outcome<WrittenRecord>> WriteRecordAsync(ReportToApprove report, ReportProposal record)
    {
        var isWritten = false;

        try
        {
            var written = await records.WriteAsync(report, record, CancellationToken.None);

            isWritten = written.Ok;

            return written;
        }
        finally
        {
            if (!isWritten)
                await MoveAsync(report.Id, ReceivedProblemReport.ApprovedStatus, report.Status, CancellationToken.None);
        }
    }

    // The record's reference is saved before the reply is tried: a failing mail server can't lose it.
    private async Task<ApprovedReport> CompleteAsync(ReportToApprove report, WrittenRecord written, string? reply)
    {
        await RowOf(report.Id).ExecuteUpdateAsync(set => set
            .SetProperty(row => row.RecordRef, written.Reference)
            .SetProperty(row => row.ReplyText, row => reply ?? row.ReplyText));

        if (reply is null)
            return new ApprovedReport(written.Reference, false, null);

        var replyError = await replies.SendAsync(report, reply, CancellationToken.None);

        if (replyError is not null)
            return new ApprovedReport(written.Reference, false, replyError);

        await MarkRepliedAsync(report.Id);

        return new ApprovedReport(written.Reference, true, null);
    }

    private Task<int> MarkRepliedAsync(Guid id)
    {
        DateTime? now = clock.GetUtcNow().UtcDateTime;

        return RowOf(id).ExecuteUpdateAsync(set => set.SetProperty(row => row.RepliedAt, now));
    }

    private Task<int> MoveAsync(Guid id, string from, string to, CancellationToken cancellation)
    {
        return RowOf(id).Where(row => row.Status == from).ExecuteUpdateAsync(set => set.SetProperty(row => row.Status, to), cancellation);
    }

    private IQueryable<ReceivedProblemReport> RowOf(Guid id) => db.Set<ReceivedProblemReport>().Where(row => row.Id == id);

    private static string? ReplyOf(ApproveReportRequest request)
    {
        return string.IsNullOrWhiteSpace(request.Reply) ? null : request.Reply.Trim();
    }

    private static Outcome<ApprovedReport> Refused(Problem problem) => Outcome<ApprovedReport>.Failure(problem);
}
