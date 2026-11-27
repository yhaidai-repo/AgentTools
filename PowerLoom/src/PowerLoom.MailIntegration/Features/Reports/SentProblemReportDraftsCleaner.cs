using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.MailIntegration.Features.Reports.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Reports;

// The vault's problem-report drafts nobody sent: gone after a day, with their files. Sent reports stay.
public sealed class SentProblemReportDraftsCleaner(PowerLoomDbContext db) : IArtefactCleaner
{
    public const string StoreName = "problem-report-drafts";

    public string Store => StoreName;

    public async Task<CleanerResult> CleanAsync(CleanupContext context, CancellationToken cancellation)
    {
        var expired = await ExpiredAsync(context.Vault, (context.Now - ProblemReportLimits.DraftKept).UtcDateTime, cancellation);

        if (!context.DryRun)
            await DeleteAsync(expired, cancellation);

        return new CleanerResult(expired.Select(draft => ActionOf(draft, context.DryRun)).ToList());
    }

    private Task<List<ExpiredDraft>> ExpiredAsync(string vault, DateTime cutoff, CancellationToken cancellation)
    {
        return db.Set<SentProblemReport>()
            .Where(report => report.Vault == vault && report.Status == SentProblemReport.DraftStatus && report.CreatedAt < cutoff)
            .OrderBy(report => report.CreatedAt)
            .Select(report => new ExpiredDraft(report.Id, report.CreatedAt, report.MailText.Length + report.Files.Sum(file => (long)file.Content.Length)))
            .ToListAsync(cancellation);
    }

    // Still a draft at the moment of deleting: one sent since the list was read stays.
    private Task<int> DeleteAsync(List<ExpiredDraft> expired, CancellationToken cancellation)
    {
        var ids = expired.Select(draft => draft.Id).ToList();

        return db.Set<SentProblemReport>().Where(report => ids.Contains(report.Id) && report.Status == SentProblemReport.DraftStatus).ExecuteDeleteAsync(cancellation);
    }

    private static CleanupAction ActionOf(ExpiredDraft draft, bool dryRun)
    {
        var target = $"unsent problem report {draft.Id}";

        return dryRun ? CleanupAction.Planned(StoreName, target, draft.Bytes, draft.CreatedAt) : CleanupAction.Removed(StoreName, target, draft.Bytes, draft.CreatedAt);
    }
}
