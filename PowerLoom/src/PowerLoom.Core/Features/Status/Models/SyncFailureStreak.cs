namespace PowerLoom.Features.Status.Models;

// A vault's sync of one kind (a job stage) that has only failed since `Since`; `Error` is its latest run's.
public sealed record SyncFailureStreak(string Stage, string Vault, DateTime Since, string? Error);
