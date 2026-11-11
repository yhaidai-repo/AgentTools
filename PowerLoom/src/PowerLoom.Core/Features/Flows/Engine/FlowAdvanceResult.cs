using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows.Engine;

// What one advance did: the execution's status afterwards (null when it doesn't exist) and the tasks it created, with the
// execution row as the advance left it (tracked; null when it doesn't exist).
public sealed record FlowAdvanceResult(string ExecutionId, string? Status, IReadOnlyList<string> CreatedTaskIds, FlowExecution? Execution = null);
