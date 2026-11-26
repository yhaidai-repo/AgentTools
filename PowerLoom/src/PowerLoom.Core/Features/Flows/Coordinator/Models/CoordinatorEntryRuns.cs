namespace PowerLoom.Features.Flows.Coordinator.Models;

// The latest run of an entry's task, and the latest one a provider's usage limit did not stop; 0 where it has none.
public sealed record CoordinatorEntryRuns(long Latest, long LatestUnlimited);
