using System.Linq.Expressions;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.Dispatch.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Agents.Dispatch;

// An agent's open tasks in the order they are started: the tasks a person started first (Create and run, a flow run started by
// hand, a fix task), so a free runner slot never goes to a scheduled agent's task ahead of them; then the tasks with a priority of
// their own (1 first), then a vault's current sprint, then ADO backlog order, then age. Its tasks are the ones pinned to it and the ones for any agent of a kind it handles (user decision 2026-10-13);
// tasks without a PBI too (a chat draft's tech-writer task). The tasks a person starts by hand (the fix task) are listed only for
// a person's run: the schedule never picks them.
public static class OpenAgentTasks
{
    private const string CurrentSprintKey = "currentSprint";

    // The task's data names who made it (ItemData.CreatedBy): a person's task says "user"; a schedule's tick, an agent and the flow
    // engine's sync say otherwise. Tasks a schedule made before it stamped "schedule" still carry the "user" and a scheduleId.
    private const string StartedByPersonData = "{\"" + ItemData.CreatedBy + "\":\"" + ItemData.CreatedByUser + "\"}";
    private const string ScheduleIdKey = "scheduleId";

    // One page of them, the next `take` after the ones already seen (`except`): a held task stays open and is skipped, so the
    // dispatch walks on page by page instead of loading every open task. Only a person's run (`explicitRun`) lists the tasks a
    // person starts by hand; the filter is part of the query, so such a task never takes a place in a page.
    public static async Task<List<LocalItem>> ListAsync(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun, IReadOnlyCollection<string> except, int take, CancellationToken cancellation)
    {
        return (await PageAsync(db, agentId, handles, sagaLiveSince, explicitRun, except, null, take, cancellation)).Tasks;
    }

    // The page that follows the task with the key `after` (null: from the top), with the key of its last task: a walk that stops hands
    // it to the next message, which goes on from there.
    public static Task<OpenTaskPage> PageAfterAsync(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun, OpenTaskKey? after, int take, CancellationToken cancellation)
    {
        return PageAsync(db, agentId, handles, sagaLiveSince, explicitRun, [], after, take, cancellation);
    }

    private static async Task<OpenTaskPage> PageAsync(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun, IReadOnlyCollection<string> except, OpenTaskKey? after, int take, CancellationToken cancellation)
    {
        var sprints = await CurrentSprintsAsync(db, cancellation);
        string[] byHand = [.. TaskActions.StartedByHand];
        var ranked = OpenTasks(db, agentId, handles, sagaLiveSince, explicitRun).AsNoTracking()
            .Where(task => !except.Contains(task.Id))
            .Select(task => new
            {
                Task = task,
                Hand = byHand.Contains(task.Kind) || (task.Data != null && EF.Functions.JsonContains(task.Data, StartedByPersonData) && !EF.Functions.JsonExists(task.Data, ScheduleIdKey)) ? 0 : 1,
                PriorityMissing = task.Priority == null ? 1 : 0,
                Priority = task.Priority ?? (short)0,
                OutsideSprint = task.Pbi != null && task.Pbi.IterationPath != null && sprints.Contains(task.Pbi.IterationPath) ? 0 : 1,
                NoBacklog = task.Pbi == null || task.Pbi.BacklogPriority == null ? 1 : 0,
                Backlog = task.Pbi == null ? 0 : task.Pbi.BacklogPriority ?? 0,
                task.CreatedAt,
            });

        if (after is not null)
        {
            ranked = ranked.Where(row => row.Hand > after.Hand || (row.Hand == after.Hand && (row.PriorityMissing > after.PriorityMissing || (row.PriorityMissing == after.PriorityMissing && (row.Priority > after.Priority || (row.Priority == after.Priority && (row.OutsideSprint > after.OutsideSprint || (row.OutsideSprint == after.OutsideSprint && (row.NoBacklog > after.NoBacklog || (row.NoBacklog == after.NoBacklog && (row.Backlog > after.Backlog || (row.Backlog == after.Backlog && (row.CreatedAt > after.CreatedAt || (row.CreatedAt == after.CreatedAt && row.Task.Id.CompareTo(after.Id) > 0))))))))))))));
        }

        var rows = await ranked.OrderBy(row => row.Hand).ThenBy(row => row.PriorityMissing).ThenBy(row => row.Priority).ThenBy(row => row.OutsideSprint).ThenBy(row => row.NoBacklog).ThenBy(row => row.Backlog).ThenBy(row => row.CreatedAt).ThenBy(row => row.Task.Id)
            .Take(take)
            .ToListAsync(cancellation);
        var last = rows.LastOrDefault();

        return new OpenTaskPage(rows.Select(row => row.Task).ToList(), last is null ? null : new OpenTaskKey(last.Hand, last.PriorityMissing, last.Priority, last.OutsideSprint, last.NoBacklog, last.Backlog, last.CreatedAt, last.Task.Id));
    }

    // The one task a person starts by name: it, when it is open and one this agent takes (a fix task included); null otherwise.
    public static Task<LocalItem?> FindAsync(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, string taskId, CancellationToken cancellation)
    {
        return OpenTasks(db, agentId, handles, sagaLiveSince, explicitRun: true).AsNoTracking().Where(task => task.Id == taskId).SingleOrDefaultAsync(cancellation);
    }

    // An open task whose previous run's saga has not ended yet: it is not listed, and starts with the next dispatch after the saga ends.
    public static Task<bool> IsFinishingAsync(PowerLoomDbContext db, string taskId, DateTime sagaLiveSince, CancellationToken cancellation)
    {
        var liveSagas = LiveSagas(db, sagaLiveSince);

        return db.LocalItems.AnyAsync(task => task.Id == taskId && task.Status == ItemStatus.Open && liveSagas.Any(saga => saga.Id == task.Id), cancellation);
    }

    public static Task<int> CountAsync(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun, CancellationToken cancellation)
    {
        return OpenTasks(db, agentId, handles, sagaLiveSince, explicitRun).CountAsync(cancellation);
    }

    public static Task<List<string>> IdsAsync(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun, CancellationToken cancellation)
    {
        return OpenTasks(db, agentId, handles, sagaLiveSince, explicitRun).Select(task => task.Id).ToListAsync(cancellation);
    }

    // The open tasks of this agent that run on `provider`: the ones whose own model (data.runModel) is one of its models, and, when
    // `provider` is the agent's own, the ones without a model the catalog lists. The filter mirrors ModelProviders.OfTask.
    public static Task<List<string>> IdsOnProviderAsync(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun, string provider, string agentProvider, CancellationToken cancellation)
    {
        return OnProvider(db, agentId, handles, sagaLiveSince, explicitRun, provider, agentProvider).Select(task => task.Id).ToListAsync(cancellation);
    }

    public static Task<int> CountOnProviderAsync(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun, string provider, string agentProvider, CancellationToken cancellation)
    {
        return OnProvider(db, agentId, handles, sagaLiveSince, explicitRun, provider, agentProvider).CountAsync(cancellation);
    }

    private static IQueryable<LocalItem> OnProvider(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun, string provider, string agentProvider)
    {
        var providerModels = ModelProviders.ModelsOf(provider);
        var knownModels = ModelProviders.KnownModels;
        var isAgentsProvider = provider == agentProvider;
        var onProvider = db.LocalItems.FromSql($"select * from local_item where coalesce(data->'runModel'->>'model', '') = any({providerModels}) or ({isAgentsProvider} and not (coalesce(data->'runModel'->>'model', '') = any({knownModels})))");

        return OpenTasks(onProvider, db, agentId, handles, sagaLiveSince, explicitRun);
    }

    // Open tasks of this agent that a pass skipped because their previous run's saga is still alive: one query for the whole pass.
    public static Task<bool> AnyFinishingAsync(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun, CancellationToken cancellation)
    {
        var liveSagas = LiveSagas(db, sagaLiveSince);

        return OpenTasksOfAgent(db, agentId, handles, explicitRun).AnyAsync(task => liveSagas.Any(saga => saga.Id == task.Id), cancellation);
    }

    // Open tasks of this agent the runner refused to start while runs in progress reserved its daily budget (BudgetHold).
    public static Task<bool> AnyHeldForReservationAsync(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, CancellationToken cancellation)
    {
        var pattern = $"%{BudgetHold.ReservationMarker}%";
        var heldForReservation = db.LocalItems.FromSql($"select * from local_item where held_by::text like {pattern}");

        return OpenTasksOfAgent(heldForReservation, agentId, handles, explicitRun: false).AnyAsync(cancellation);
    }

    private static IQueryable<LocalItem> OpenTasks(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun) => OpenTasks(db.LocalItems, db, agentId, handles, sagaLiveSince, explicitRun);

    private static IQueryable<LocalItem> OpenTasks(IQueryable<LocalItem> tasks, PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, DateTime sagaLiveSince, bool explicitRun)
    {
        var open = OpenTasksOfAgent(tasks, agentId, handles, explicitRun).Where(HasNoLiveSaga(db, sagaLiveSince));

        return explicitRun ? open : open.Where(RetryBackoff.IsDue(DateTime.UtcNow));
    }

    private static IQueryable<LocalItem> OpenTasksOfAgent(PowerLoomDbContext db, string agentId, IReadOnlyList<string> handles, bool explicitRun) => OpenTasksOfAgent(db.LocalItems, agentId, handles, explicitRun);

    private static IQueryable<LocalItem> OpenTasksOfAgent(IQueryable<LocalItem> tasks, string agentId, IReadOnlyList<string> handles, bool explicitRun)
    {
        string[] byHand = explicitRun ? [] : [.. TaskActions.StartedByHand];
        var pinned = AgentStages.AssigneeOf(agentId);
        var kinds = TaskKinds.Parse(handles);

        return tasks.Where(task => task.Status == ItemStatus.Open && !byHand.Contains(task.Kind) && (task.Assignee == pinned || (task.Assignee == AgentStages.AnyAgent && kinds.Contains(task.Kind))));
    }

    // A run that failed fast reopens its task before its saga (id = task id) has handled AgentRunCompleted. Starting the task then
    // would send its request to that saga, which ignores a request while it is open, leaving the task in-progress with no run;
    // the next dispatch picks it up once the saga row is gone.
    private static Expression<Func<LocalItem, bool>> HasNoLiveSaga(PowerLoomDbContext db, DateTime sagaLiveSince)
    {
        var liveSagas = LiveSagas(db, sagaLiveSince);

        return task => !liveSagas.Any(saga => saga.Id == task.Id);
    }

    private static IQueryable<AgentRunSagaRow> LiveSagas(PowerLoomDbContext db, DateTime sagaLiveSince)
    {
        return db.AgentRunSagaRows.Where(saga => saga.LastModified > sagaLiveSince);
    }

    // The sync stores each vault's current sprint as a JSON string under vault:<vault>:currentSprint.
    private static async Task<List<string>> CurrentSprintsAsync(PowerLoomDbContext db, CancellationToken cancellation)
    {
        var values = await db.Configs.AsNoTracking().Where(row => row.Key.StartsWith("vault:") && row.Key.EndsWith(":" + CurrentSprintKey)).Select(row => row.Value).ToListAsync(cancellation);

        return values.Select(value => JsonSerializer.Deserialize<string>(value)).Where(sprint => !string.IsNullOrEmpty(sprint)).Select(sprint => sprint!).ToList();
    }
}
