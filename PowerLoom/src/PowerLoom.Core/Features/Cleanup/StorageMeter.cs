using PowerLoom.Features.Cleanup.Models;

namespace PowerLoom.Features.Cleanup;

// Measures every cleanup store of a vault for the Settings page's chart and the storage limit; a store that fails to
// measure counts as 0 with a note, so one broken store doesn't hide the others.
public sealed class StorageMeter(IEnumerable<IStorageArea> areas, CleanupSettingsStore store, TimeProvider clock, ILogger<StorageMeter> logger)
{
    private const long BytesPerMegabyte = 1024 * 1024;

    public async Task<StorageUsage> MeasureAsync(string vault, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var usage = new List<StorageAreaUsage>();

        foreach (var area in areas)
        {
            var size = await MeasureOrFailAsync(area, vault, cancellation);

            usage.Add(new StorageAreaUsage(area.Store, size.Bytes, size.Note));
        }

        return new StorageUsage(clock.GetUtcNow(), usage, settings.StorageLimitMb * BytesPerMegabyte);
    }

    private async Task<AreaSize> MeasureOrFailAsync(IStorageArea area, string vault, CancellationToken cancellation)
    {
        try
        {
            return await area.MeasureAsync(vault, cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning(error, "storage {Vault}: store {Store} couldn't be measured", vault, area.Store);

            return AreaSize.Unknown($"failed: {error.Message}");
        }
    }
}
