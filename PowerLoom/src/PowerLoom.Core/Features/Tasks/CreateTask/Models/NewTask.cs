using PowerLoom.Domain.Tasks.Models;

namespace PowerLoom.Features.Tasks.CreateTask.Models;

// A user task to create, from the Tasks page, task_create or a schedule's tick (`ScheduleId`); checked by TaskCreation.
// `RunConfig` is what its run may create and whether it waits for approval. `ForFlow` is a task a flow run makes for itself: it
// stays out of Management's pipeline, so its one-per-PBI rule does not apply.
public sealed record NewTask(string Vault, string Type, string Title, string Description, int? PbiId, IReadOnlyList<string> Repos, int? ScheduleId = null, RunConfig? RunConfig = null, bool ForFlow = false);
