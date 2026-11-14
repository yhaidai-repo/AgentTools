namespace PowerLoom.Features.Flows.Models;

// The first task of a run that makes its own (internal: not part of the API): a start over's copy of a task target, a task
// for a PBI a sync event raised, or the restart of an execution that ran on a PBI. `Description` already holds what the old
// execution's bugs add to it. A `Title` left out means the first node's own title and a body that names the step, with
// `Description` below it. `Data` is more fields for the task's data (a draft's docs task names the draft there).
public sealed record TaskCopy(string? Title, string Description, int? PbiId, IReadOnlyList<string> Repos, string CreatedBy = "user", IReadOnlyDictionary<string, object?>? Data = null);
