using PowerLoom.Features.Cleanup.Models;

namespace PowerLoom.Features.Cleanup.Cleaners;

// A store of database rows past a retention buffer: a preview reports what is due, every other run deletes it. The
// vault's dry-run setting is for file stores: row stores free no files to inspect first and grow without it.
public abstract class DueRowsCleaner : IArtefactCleaner, IStorageArea
{
    public abstract string Store { get; }

    // The cutoff a day ahead takes every row recorded so far, whatever the clock of the one who wrote it says.
    public async Task<AreaSize> MeasureAsync(string vault, CancellationToken cancellation)
    {
        var recorded = await MeasureAsync(vault, DateTimeOffset.UtcNow.AddDays(1), cancellation);

        return new AreaSize(recorded.Bytes);
    }

    public async Task<CleanerResult> CleanAsync(CleanupContext context, CancellationToken cancellation)
    {
        var cutoff = context.CutoffOf(await RetentionDaysAsync(context, cancellation));

        if (cutoff is null)
            return CleanerResult.Off;

        var due = await MeasureAsync(context.Vault, cutoff.Value, cancellation);

        if (due.Rows == 0)
            return new CleanerResult([]);

        var target = TargetOf(cutoff.Value);

        if (context.Preview)
            return new CleanerResult([CleanupAction.Planned(Store, target, due.Bytes)], $"{due.Rows} rows");

        var deleted = await DeleteAsync(context.Vault, cutoff.Value, cancellation);

        return new CleanerResult([CleanupAction.Removed(Store, target, due.Bytes)], $"{deleted} rows");
    }

    // 0 switches the store off.
    protected abstract Task<int> RetentionDaysAsync(CleanupContext context, CancellationToken cancellation);

    protected abstract string TargetOf(DateTimeOffset cutoff);

    protected abstract Task<RowsDue> MeasureAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation);

    protected abstract Task<int> DeleteAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation);
}
