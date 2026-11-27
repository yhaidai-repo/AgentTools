namespace PowerLoom.Features.Cleanup.Models;

// What the cleanup stores of a vault hold right now, and the limit that starts a cleanup (0 = no limit).
public sealed record StorageUsage(DateTimeOffset MeasuredAt, List<StorageAreaUsage> Areas, long LimitBytes)
{
    public long Bytes => Areas.Sum(area => area.Bytes);

    public bool IsOverLimit => LimitBytes > 0 && Bytes > LimitBytes;
}
