using PowerLoom.Contracts;

namespace PowerLoom.Features.Flows.Models;

// Why an execution can't take its target. Busy: another execution holds the PBI or task (HolderId, when it could still be read).
public sealed record FlowTargetRefusal(Problem Problem, bool Busy, string? HolderId)
{
    public static FlowTargetRefusal Other(Problem problem) => new(problem, false, null);
}
