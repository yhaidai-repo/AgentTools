using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

public sealed class StuckApprovalCronSource : ICronSource
{
    public const string Key = "problem-report-approvals";

    private const string Cron = "*/5 * * * *";

    public Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        return Task.FromResult<IReadOnlyList<CronEntry>>([new CronEntry(Key, Cron, new RecoverStuckApprovals())]);
    }
}
