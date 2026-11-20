using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Tasks.Models;

// The runs an interrupted agent-runner left running (now failed) and the tasks put back to open.
public sealed record RecoveredRuns(List<long> FailedRunIds, List<LocalItem> Tasks);
