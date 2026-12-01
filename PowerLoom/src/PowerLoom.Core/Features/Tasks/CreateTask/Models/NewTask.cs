using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;

namespace PowerLoom.Features.Tasks.CreateTask.Models;

// A user task to create, from the Tasks page, task_create or a schedule's tick (`ScheduleId`); checked by TaskCreation.
// `RunConfig` is what its run may create and whether it waits for approval. `ForFlow` is a task a flow run makes for itself: it
// stays out of Management's pipeline, so its one-per-PBI rule does not apply. `HeldFor` is a task for a flow that starts next (New
// task → Create and run): a flow's task too, it goes to the flow's first agent and waits blocked until the flow claims it.
// `CreatedBy` is who made it (ItemData.CreatedByUser unless a schedule or an agent did). `PcCheckout` is the PC checkout an agent task names.
// `Priority` is the task's own place in the dispatch order (TaskPriorities).
// `PinnedAgent` is the one agent that may take it, instead of any agent that handles its kind.
public sealed record NewTask(string Vault, string Type, string Title, string Description, int? PbiId, IReadOnlyList<string> Repos, int? ScheduleId = null, RunConfig? RunConfig = null, bool ForFlow = false, FlowHold? HeldFor = null, string CreatedBy = ItemData.CreatedByUser, RunModel? RunModel = null, string? PcCheckout = null, int? Priority = null, string? PinnedAgent = null);
