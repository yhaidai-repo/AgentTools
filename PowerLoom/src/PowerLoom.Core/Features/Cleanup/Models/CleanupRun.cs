namespace PowerLoom.Features.Cleanup.Models;

// What one run of the cleanup produced: the report, and every action behind it for the log.
public sealed record CleanupRun(CleanupReport Report, IReadOnlyList<CleanupAction> Actions);
