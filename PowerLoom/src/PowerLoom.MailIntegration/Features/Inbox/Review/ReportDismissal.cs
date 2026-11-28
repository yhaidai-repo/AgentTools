using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// The author sets a report aside: nothing is recorded or mailed. An approved report is set aside only while its reply is still
// due (user decision 2026-11-28): its record stays, and no reply goes out.
public sealed class ReportDismissal(PowerLoomDbContext db, ReportDeskTasks deskTasks, TimeProvider clock)
{
    private const string NotDismissable = "A report being approved, or approved with its reply sent, being sent or left out, isn't dismissed: reload it.";

    public async Task<Problem?> DismissAsync(Guid id, CancellationToken cancellation)
    {
        if (!await TryDismissAsync(id, cancellation))
            return await RefusalOfAsync(id, cancellation);

        var taskId = await RowOf(id).Select(report => report.TaskId).SingleOrDefaultAsync(CancellationToken.None);

        await deskTasks.CloseAsync(taskId, ItemStatus.Cancelled);

        return null;
    }

    // Each move is one conditional update, so a send or an approval arriving at the same moment and this can't both get the report.
    private async Task<bool> TryDismissAsync(Guid id, CancellationToken cancellation)
    {
        var undecided = RowOf(id).Where(report => report.Status != ReceivedProblemReport.ApprovedStatus && report.Status != ReceivedProblemReport.ApprovingStatus);

        if (await MoveToDismissedAsync(undecided, cancellation) > 0)
            return true;

        return await MoveToDismissedAsync(RowOf(id).WhereReplyDue(Now), cancellation) > 0;
    }

    private Task<int> MoveToDismissedAsync(IQueryable<ReceivedProblemReport> reports, CancellationToken cancellation)
    {
        DateTime? now = Now;

        return reports.ExecuteUpdateAsync(set => set
            .SetProperty(report => report.Status, ReceivedProblemReport.DismissedStatus)
            .SetProperty(report => report.DismissedAt, report => report.DismissedAt ?? now)
            .SetProperty(report => report.ReplySendingAt, (DateTime?)null), cancellation);
    }

    private async Task<Problem> RefusalOfAsync(Guid id, CancellationToken cancellation)
    {
        var exists = await RowOf(id).AnyAsync(cancellation);

        return exists ? Problem.Conflict(NotDismissable) : ReceivedReportQueries.NoReport(id);
    }

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    private IQueryable<ReceivedProblemReport> RowOf(Guid id) => db.Set<ReceivedProblemReport>().Where(report => report.Id == id);
}
