using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// A report left `approving` past the allowed time goes back to the author, to be approved again: its approval stopped, or is
// too slow to count. Whether it had written its record isn't known here, so approving again may write a second one.
public sealed class StuckApprovalRecovery(PowerLoomDbContext db, TimeProvider clock)
{
    // Far longer than writing a record takes. An approval still at work after it changes nothing (ReportApproval checks its claim).
    public static readonly TimeSpan ApprovalAllowed = TimeSpan.FromMinutes(15);

    public Task<int> RecoverAsync(CancellationToken cancellation)
    {
        var stuckBefore = clock.GetUtcNow().UtcDateTime - ApprovalAllowed;

        return db.Set<ReceivedProblemReport>()
            .Where(report => report.Status == ReceivedProblemReport.ApprovingStatus && report.ApprovingAt < stuckBefore)
            .ExecuteUpdateAsync(set => set
                .SetProperty(report => report.Status, report => report.Proposal == null ? ReceivedProblemReport.ReceivedStatus : ReceivedProblemReport.ProposedStatus)
                .SetProperty(report => report.ApprovingAt, (DateTime?)null), cancellation);
    }
}
