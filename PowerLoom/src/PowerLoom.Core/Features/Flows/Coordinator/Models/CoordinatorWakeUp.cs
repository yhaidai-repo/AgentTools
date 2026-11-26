namespace PowerLoom.Features.Flows.Coordinator.Models;

// Whether the dispatcher may wake a task now: the execution whose items don't hold it (null: none), the items it is woken for, the entry
// runs the wake-up is noted at, and why open items wake it no more.
public sealed record CoordinatorWakeUp(string? WaivedExecution, IReadOnlyList<string> ItemIds, CoordinatorEntryRuns Runs, IReadOnlyList<string> WaitsForPerson)
{
    public static CoordinatorWakeUp None { get; } = new(null, [], new CoordinatorEntryRuns(0, 0), []);
}
