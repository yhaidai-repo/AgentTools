namespace PowerLoom.Features.Flows.Models;

// What became of one flow of a sync event: started (both null), refused with a reason, or thrown at by an unexpected failure.
// `Busy`: refused because the event's PBI has an active execution; the flow is tried again once that one ends.
// `Skipped`: left out on purpose (the flow would only repeat work that exists), so nothing is retried.
public sealed record FlowTriggerRunResult(string FlowId, string? Problem, Exception? Error, FlowTargetRefusal? Busy = null, bool Skipped = false)
{
    public bool Started => Problem is null && Error is null;

    public bool Waiting => Busy is not null;

    public string Failure => Error is null ? $"{FlowId}: {Problem}" : $"{FlowId}: {Error.Message}";
}
