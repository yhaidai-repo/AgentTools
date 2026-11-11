namespace PowerLoom.Domain.Pbis.Models;

// What a bug reported in PowerLoom is linked to, besides the PBI it was found on (user decision 2026-11-11), when known: the task and the
// run that found it, and the pull request it came from. The flow execution that found it is the bug's handling execution (Bugs.MarkExecutionAsync).
public sealed record BugOrigin(string? TaskId, long? RunId, int? PrId)
{
    public static readonly BugOrigin Unknown = new(null, null, null);
}
