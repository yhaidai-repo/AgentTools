namespace PowerLoom.Features.Cleanup.Models;

// One store's share of a cleanup; `Note` says why nothing happened (off, DevHub unreachable). `Targets` are what went
// (or would go), at most CleanupJob.MaxTargetsPerStore of them; `MoreTargets` counts the rest. Reports saved before
// the targets were kept have none.
public sealed record CleanupStoreReport(string Store, int Items, long Bytes, string? Note, List<CleanupTarget>? Targets = null, int MoreTargets = 0);
