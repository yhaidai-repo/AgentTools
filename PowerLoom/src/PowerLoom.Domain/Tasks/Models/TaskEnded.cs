using PowerLoom.Persistence.Enums;

namespace PowerLoom.Domain.Tasks.Models;

// What an end did: `Applied` is false when the task was no longer in progress (a repeated call), `Status` is the task's status
// after it, `ReleasedDependents` the blocked tasks a finished task released.
public sealed record TaskEnded(bool Applied, ItemStatus Status, List<string> ReleasedDependents);
