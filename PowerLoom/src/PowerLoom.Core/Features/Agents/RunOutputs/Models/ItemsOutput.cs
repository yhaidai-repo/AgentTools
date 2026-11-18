namespace PowerLoom.Features.Agents.RunOutputs.Models;

// Items a run commits (tasks, questions, human tasks, findings, reports, follow-ups), numbered and written by PowerLoom in order.
// `ExecutionId` is the flow execution the run belongs to: nothing is written for one that was cancelled.
public sealed record ItemsOutput(string? ExecutionId, List<ItemSpec> Items);
