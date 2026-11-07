using PowerLoom.Domain.Tasks.Models;

namespace PowerLoom.Features.Tasks.CreateTask.Models;

// A user task to create, from the Tasks page, task_create or a schedule's tick (`ScheduleId`); checked by TaskCreation.
// `RunConfig` is what its run may create and whether it waits for approval.
public sealed record NewTask(string Vault, string Type, string Title, string Description, string AcceptanceCriteria, int? PbiId, IReadOnlyList<string> Repos, int? ScheduleId = null, RunConfig? RunConfig = null);
