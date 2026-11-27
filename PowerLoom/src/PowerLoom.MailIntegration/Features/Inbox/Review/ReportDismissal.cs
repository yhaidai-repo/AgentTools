using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// The author sets a report aside: nothing is recorded or mailed. An approved report has already been acted on.
public sealed class ReportDismissal(PowerLoomDbContext db)
{
    public async Task<Problem?> DismissAsync(Guid id, CancellationToken cancellation)
    {
        var dismissed = await db.Set<ReceivedProblemReport>()
            .Where(report => report.Id == id && report.Status != ReceivedProblemReport.ApprovedStatus)
            .ExecuteUpdateAsync(set => set.SetProperty(report => report.Status, ReceivedProblemReport.DismissedStatus), cancellation);

        if (dismissed > 0)
            return null;

        var exists = await db.Set<ReceivedProblemReport>().AnyAsync(report => report.Id == id, cancellation);

        return exists ? Problem.Conflict("This report was already approved.") : ReceivedReportQueries.NoReport(id);
    }
}
