namespace PowerLoom.Features.Reviews.FixTask.Models;

// An open fix task: its id and the comment and work item ids its note carries.
public sealed record OpenFixTask(string Id, IReadOnlyList<string> Ids);
