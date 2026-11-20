using PowerLoom.Domain.Tasks.Models;

namespace PowerLoom.Features.Tasks.EndTask.Models;

// How a run ended its task. `Reason` is the hold shown on the task (Released, Blocked) or the run's error (Failed); `MaxFailures`
// is the agent's limit of failed attempts (Failed only).
public sealed record EndTaskRequest(TaskEndKind Outcome, long? RunId, string? Reason, int? MaxFailures);
