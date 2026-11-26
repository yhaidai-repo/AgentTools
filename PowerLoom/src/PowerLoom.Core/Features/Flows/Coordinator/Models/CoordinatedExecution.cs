namespace PowerLoom.Features.Flows.Coordinator.Models;

// A running Auto orchestrated execution and its entry's task, the one task whose runs act in a person's place (CoordinatorScope).
public sealed record CoordinatedExecution(string ExecutionId, string Vault, string EntryTaskId);
