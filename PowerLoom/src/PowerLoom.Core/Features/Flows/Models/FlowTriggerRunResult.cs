namespace PowerLoom.Features.Flows.Models;

// What became of one flow of a sync event: started (both null), refused with a reason, or thrown at by an unexpected failure.
public sealed record FlowTriggerRunResult(string FlowId, string? Problem, Exception? Error)
{
    public bool Started => Problem is null && Error is null;

    public string Failure => Error is null ? $"{FlowId}: {Problem}" : $"{FlowId}: {Error.Message}";
}
