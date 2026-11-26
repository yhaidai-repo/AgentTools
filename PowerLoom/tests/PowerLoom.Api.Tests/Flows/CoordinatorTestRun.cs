namespace PowerLoom.Api.Tests.Flows;

// An execution CoordinatorAutoTests started, its entry's task and the run of it that acts as the Coordinator (0 when none began).
internal sealed record CoordinatorTestRun(string ExecutionId, string EntryId, long RunId);
