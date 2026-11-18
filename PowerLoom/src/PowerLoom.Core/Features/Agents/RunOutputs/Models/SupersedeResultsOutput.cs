namespace PowerLoom.Features.Agents.RunOutputs.Models;

// A re-run task gets a new result; the earlier final ones of the task stay for history but no longer count.
public sealed record SupersedeResultsOutput(string TaskId, string KeepId, string Actor);
