namespace PowerLoom.Api.Tests.Flows;

// An execution OrchestratedTestExecution started, its entry's task and the run of it that acts as the Coordinator.
internal sealed record StartedExecution(string ExecutionId, string EntryId, long RunId);
