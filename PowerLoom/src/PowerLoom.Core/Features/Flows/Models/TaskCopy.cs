namespace PowerLoom.Features.Flows.Models;

// The fields a start over copies of a task target (internal: not part of the API); `Description` already holds what the old
// execution's bugs add to it.
public sealed record TaskCopy(string Title, string Description, string AcceptanceCriteria, int? PbiId, IReadOnlyList<string> Repos);
