namespace PowerLoom.Features.Agents.RunOutputs.Models;

// Where an item a run asks a person belongs: under the run's task and, while it runs, in that task's flow execution, at the task's node and
// round. All null for a call without a run; the execution, node and round are null when the task is outside a flow or its execution ended.
public sealed record RunItemPlace(string? ParentId, string? FlowExecutionId, string? FlowNodeId, int? FlowRound)
{
    public static readonly RunItemPlace None = new(null, null, null, null);
}
