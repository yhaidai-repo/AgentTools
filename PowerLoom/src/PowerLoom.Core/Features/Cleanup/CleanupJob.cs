using PowerLoom.Features.Cleanup.Models;

namespace PowerLoom.Features.Cleanup;

// One run of the cleanup of a vault: every cleaner with the vault's settings; a failing store doesn't stop the others.
// A preview is the same run as a dry run whatever the settings say, so it never deletes.
public sealed class CleanupJob(CleanupSettingsStore store, IEnumerable<IArtefactCleaner> cleaners, TimeProvider clock, ILogger<CleanupJob> logger)
{
    public const int MaxTargetsPerStore = 200;

    public async Task<CleanupRun> RunAsync(string vault, bool preview, CancellationToken cancellation)
    {
        var context = new CleanupContext(vault, await store.ReadAsync(vault, cancellation), clock.GetUtcNow(), preview);
        var stores = new List<CleanupStoreReport>();
        var actions = new List<CleanupAction>();
        var errors = new List<string>();

        foreach (var cleaner in cleaners)
        {
            var result = await CleanOrFailAsync(cleaner, context, errors, cancellation);

            actions.AddRange(result.Actions);
            stores.Add(ReportOf(cleaner.Store, result, context.Now));
        }

        return new CleanupRun(new CleanupReport(context.Now, context.DryRun, stores, errors), actions);
    }

    private async Task<CleanerResult> CleanOrFailAsync(IArtefactCleaner cleaner, CleanupContext context, List<string> errors, CancellationToken cancellation)
    {
        try
        {
            return await cleaner.CleanAsync(context, cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogError(error, "cleanup {Vault}: store {Store} failed", context.Vault, cleaner.Store);
            errors.Add($"{cleaner.Store}: {error.Message}");

            return CleanerResult.Skipped($"failed: {error.Message}");
        }
    }

    private static CleanupStoreReport ReportOf(string store, CleanerResult result, DateTimeOffset now)
    {
        var counted = result.Actions.Where(action => action.Error is null).ToList();
        var targets = counted.Take(MaxTargetsPerStore).Select(action => new CleanupTarget(action.Target, action.Bytes, AgeDaysOf(action.Since, now))).ToList();

        return new CleanupStoreReport(store, counted.Count, counted.Sum(action => action.Bytes), result.Note, targets, counted.Count - targets.Count);
    }

    private static int? AgeDaysOf(DateTimeOffset? since, DateTimeOffset now) => since is null ? null : Math.Max(0, (int)(now - since.Value).TotalDays);
}
