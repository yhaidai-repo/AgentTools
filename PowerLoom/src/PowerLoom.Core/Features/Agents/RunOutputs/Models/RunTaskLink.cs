using System.Text.Json;

namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The task a run works for, the flow execution that task belongs to and the model it carries (`data.runModel`); each is null when the run has no task or the task is outside a flow.
public sealed record RunTaskLink(string? TaskId, string? FlowExecutionId, JsonElement? RunModel = null)
{
    public static readonly RunTaskLink None = new(null, null);
}
