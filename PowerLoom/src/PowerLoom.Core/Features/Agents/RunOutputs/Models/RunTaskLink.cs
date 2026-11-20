namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The task a run works for and the flow execution that task belongs to; both are null when the run has no task or the task is outside a flow.
public sealed record RunTaskLink(string? TaskId, string? FlowExecutionId)
{
    public static readonly RunTaskLink None = new(null, null);
}
