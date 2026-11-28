using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// The author's one approval of a report: the record is written, then the reply mailed. Nothing from a report reaches a
// vault any other way (user decision 2026-11-27).
public sealed class ReportApproval(PowerLoomDbContext db, ReportRecordWriting records, ReportReplyDelivery delivery, ReportDeskTasks deskTasks, TimeProvider clock)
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

        return await CompleteAsync(report.Value, written.Value, ReplyOf(request));
    }

    // The status changes before anything is written, and only from the one just read: of two approvals arriving together
    // one gets the report, so there is one record and one reply.
    private async Task<Outcome<ReportToApprove>> ClaimAsync(Guid id, CancellationToken cancellation)
    {
        var report = await ToApproveAsync(id, cancellation);

        if (report is null)
            return Outcome<ReportToApprove>.Failure(ReceivedReportQueries.NoReport(id));

        if (report.Status is not (ReceivedProblemReport.ReceivedStatus or ReceivedProblemReport.ProposedStatus))
            return Outcome<ReportToApprove>.Failure(Problem.Conflict($"This report is {report.Status}: only a received or proposed report is approved."));

        var claimed = report with { ClaimedAt = Now };

        if (await MoveToApprovingAsync(claimed, cancellation) == 0)
            return Outcome<ReportToApprove>.Failure(Problem.Conflict("This report changed meanwhile: reload it and try again."));

        return Outcome<ReportToApprove>.Success(claimed);
    }

    private Task<ReportToApprove?> ToApproveAsync(Guid id, CancellationToken cancellation)
    {
        return RowOf(id)
            .Select(row => new ReportToApprove(row.Id, row.Status, row.Sender, row.Subject, row.MessageId, db.LocalItems.Where(task => task.Id == row.TaskId).Select(task => task.Vault).FirstOrDefault(), row.TaskId))
            .SingleOrDefaultAsync(cancellation);
    }

    private Task<int> MoveToApprovingAsync(ReportToApprove report, CancellationToken cancellation)
    {
        return RowOf(report.Id)
            .Where(row => row.Status == report.Status)
            .ExecuteUpdateAsync(set => set
                .SetProperty(row => row.Status, ReceivedProblemReport.ApprovingStatus)
                .SetProperty(row => row.ApprovingAt, report.ClaimedAt), cancellation);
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
                await GiveBackAsync(report);
        }
    }

    private Task<int> GiveBackAsync(ReportToApprove report)
    {
        return ClaimedRowOf(report)
            .ExecuteUpdateAsync(set => set
                .SetProperty(row => row.Status, report.Status)
                .SetProperty(row => row.ApprovingAt, (DateTime?)null));
    }

    // The record's reference is saved before the reply is tried: a failing mail server can't lose it.
    private async Task<Outcome<ApprovedReport>> CompleteAsync(ReportToApprove report, WrittenRecord written, string? reply)
    {
        if (await SaveApprovalAsync(report, written.Reference, reply) == 0)
            return Refused(TakenBack(written.Reference));

        var replyError = reply is null ? null : await delivery.DeliverAsync(report.Id, new ReplyTarget(report.Sender, report.Subject, report.MessageId), reply);

        await deskTasks.CloseAsync(report.TaskId, ItemStatus.Done);

        return Outcome<ApprovedReport>.Success(new ApprovedReport(written.Reference, reply is not null && replyError is null, replyError));
    }

    // One update: an approved report with a reply to send is never without the reply's claim, so "Send reply" can't mail it a
    // second time, and one approved without a reply is marked so from the start.
    private Task<int> SaveApprovalAsync(ReportToApprove report, string? reference, string? reply)
    {
        DateTime? replyClaimedAt = reply is null ? null : Now;
        DateTime? replySkippedAt = reply is null ? Now : null;

        return ClaimedRowOf(report).ExecuteUpdateAsync(set => set
            .SetProperty(row => row.Status, ReceivedProblemReport.ApprovedStatus)
            .SetProperty(row => row.ApprovingAt, (DateTime?)null)
            .SetProperty(row => row.RecordRef, reference)
            .SetProperty(row => row.ReplyText, row => reply ?? row.ReplyText)
            .SetProperty(row => row.ReplySendingAt, replyClaimedAt)
            .SetProperty(row => row.ReplySkippedAt, replySkippedAt));
    }

    // Empty once the recovery took the report back, whatever happened to it since.
    private IQueryable<ReceivedProblemReport> ClaimedRowOf(ReportToApprove report)
    {
        return RowOf(report.Id).Where(row => row.Status == ReceivedProblemReport.ApprovingStatus && row.ApprovingAt == report.ClaimedAt);
    }

    private static Problem TakenBack(string? reference)
    {
        var record = reference is null ? "" : $" The record {reference} was already written: check it before approving again.";

        return Problem.Conflict($"This approval took too long and the report was taken back: nothing of it was saved on the report and no reply was sent.{record}");
    }

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    private IQueryable<ReceivedProblemReport> RowOf(Guid id) => db.Set<ReceivedProblemReport>().Where(row => row.Id == id);

    private static string? ReplyOf(ApproveReportRequest request)
    {
        return string.IsNullOrWhiteSpace(request.Reply) ? null : request.Reply.Trim();
    }

    private static Outcome<ApprovedReport> Refused(Problem problem) => Outcome<ApprovedReport>.Failure(problem);
}
