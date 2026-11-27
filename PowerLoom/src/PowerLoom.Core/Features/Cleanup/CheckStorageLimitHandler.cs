using PowerLoom.Features.Cleanup.Models;
using Wolverine;

namespace PowerLoom.Features.Cleanup;

// Starts the vault's cleanup when its stores hold more than the limit. A cleanup only takes what is past its keep period,
// so a second one right after frees almost nothing: after any cleanup the limit waits out a pause before it starts another.
public static class CheckStorageLimitHandler
{
    public static readonly TimeSpan Pause = TimeSpan.FromHours(6);

    public static async Task Handle(CheckStorageLimit message, CleanupSettingsStore store, StorageMeter meter, IMessageBus bus, TimeProvider clock, ILogger<CheckStorageLimit> logger, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(message.Vault, cancellation);

        if (settings.StorageLimitMb <= 0)
            return;

        if (await CleanedRecentlyAsync(message.Vault, store, clock, cancellation))
            return;

        var usage = await meter.MeasureAsync(message.Vault, cancellation);

        if (!usage.IsOverLimit)
            return;

        logger.LogInformation("storage {Vault}: {Bytes} bytes past the {Limit} byte limit, cleanup starts", message.Vault, usage.Bytes, usage.LimitBytes);
        await bus.PublishAsync(new CleanUpArtefacts(message.Vault, CleanupTrigger.StorageLimit));
    }

    private static async Task<bool> CleanedRecentlyAsync(string vault, CleanupSettingsStore store, TimeProvider clock, CancellationToken cancellation)
    {
        var report = await store.ReadReportAsync(vault, cancellation);

        return report is not null && clock.GetUtcNow() - report.RanAt < Pause;
    }
}
