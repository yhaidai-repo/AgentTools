using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows.Models;

// A node's task of one round of its loop (FlowExecutionTasks.RoundTasksOf).
public sealed record RoundTask(int Round, LocalItem Task);
