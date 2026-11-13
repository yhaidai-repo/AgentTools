namespace PowerLoom.Features.Flows.Models;

// An execution that still holds a PBI or a task target (FlowTargetGuard): what a refused start names.
public sealed record ActiveFlowExecution(string Id, string FlowName, int? TargetPbiId, string? TargetItemId);
