using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Tasks.Models;

// The runs an interrupted agent-runner left running (now failed), the tasks put back to open, and the open tasks that carried the
// interrupted reason without ever having a run (their reason was cleared).
public sealed record RecoveredRuns(List<long> FailedRunIds, List<LocalItem> Tasks, List<LocalItem> Cleared);
