using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// The settled received reports (answered, approved without a reply, dismissed or refused) of the vault's tasks past the keep
// period: gone with their files, the oldest first, at most the configured number per run. One whose task is gone belongs to no
// vault, so any vault's cleanup takes it. A report still waiting for the author, or for its reply, stays.
public sealed class ReceivedProblemReportsCleaner(PowerLoomDbContext db, IOptions<ReportReceivingOptions> options) : IArtefactCleaner, IStorageArea
{
    public const string StoreName = "received-problem-reports";

    public string Store => StoreName;

    public async Task<AreaSize> MeasureAsync(string vault, CancellationToken cancellation)
    {
        var bytes = await OfVault(vault).SelectMany(report => report.Files).SumAsync(file => (long)file.Content.Length, cancellation);

        return new AreaSize(bytes);
    }

    public async Task<CleanerResult> CleanAsync(CleanupContext context, CancellationToken cancellation)
    {
        var cutoff = context.CutoffOf(context.Settings.ReceivedReportDays);

        if (cutoff is null)
            return CleanerResult.Off;

        var expired = await ExpiredAsync(context.Vault, cutoff.Value.UtcDateTime, cancellation);

        if (!context.DryRun)
            await DeleteAsync(expired, cancellation);

        return new CleanerResult(expired.Select(report => ActionOf(report, context.DryRun)).ToList());
    }

    private Task<List<ExpiredReceivedReport>> ExpiredAsync(string vault, DateTime cutoff, CancellationToken cancellation)
    {
        return Settled(OfVault(vault))
            .Where(report => (report.RepliedAt ?? report.ReplySkippedAt ?? report.DismissedAt ?? report.CreatedAt) < cutoff)
            .OrderBy(report => report.CreatedAt)
            .ThenBy(report => report.Id)
            .Take(options.Value.MaxRemovedPerCleanup)
            .Select(report => new ExpiredReceivedReport(report.Id, report.RepliedAt ?? report.ReplySkippedAt ?? report.DismissedAt ?? report.CreatedAt, report.Files.Sum(file => (long)file.Content.Length)))
            .ToListAsync(cancellation);
    }

    // Still settled at the moment of deleting. The files go with their report (the database cascades).
    private Task<int> DeleteAsync(List<ExpiredReceivedReport> expired, CancellationToken cancellation)
    {
        var ids = expired.Select(report => report.Id).ToList();

        return Settled(db.Set<ReceivedProblemReport>()).Where(report => ids.Contains(report.Id)).ExecuteDeleteAsync(cancellation);
    }

    private IQueryable<ReceivedProblemReport> OfVault(string vault)
    {
        return db.Set<ReceivedProblemReport>().Where(report => !db.LocalItems.Any(task => task.Id == report.TaskId && task.Vault != vault));
    }

    private static IQueryable<ReceivedProblemReport> Settled(IQueryable<ReceivedProblemReport> reports)
    {
        return reports.Where(report => report.Status == ReceivedProblemReport.DismissedStatus
            || report.Status == ReceivedProblemReport.RefusedStatus
            || (report.Status == ReceivedProblemReport.ApprovedStatus && (report.RepliedAt != null || report.ReplySkippedAt != null)));
    }

    private static CleanupAction ActionOf(ExpiredReceivedReport report, bool dryRun)
    {
        var target = $"received problem report {report.Id}";

        return dryRun ? CleanupAction.Planned(StoreName, target, report.Bytes, report.SettledAt) : CleanupAction.Removed(StoreName, target, report.Bytes, report.SettledAt);
    }
}
