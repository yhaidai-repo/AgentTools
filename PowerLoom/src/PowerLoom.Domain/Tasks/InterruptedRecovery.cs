using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Tasks;

// At the agent-runner's start: runs still `running` belonged to a process that is gone. They fail visibly and their tasks go back
// to open, so the dispatcher hands them out again; a task in `liveTaskIds` (the runner is running it now) keeps its run, at a cold
// start there is none. The hold shown on a reopened task is a label, never a gate (the dispatch ignores it and the claim clears it):
// a task whose run was cut short carries the reason, a task claimed before its run began (a restart in between) carries none, as
// nothing of it ran. Attempts are not counted either way.
public static class InterruptedRecovery
{
    public const string Reason = "Interrupted: the agent-runner stopped during the run";

    private const string NoHold = "[]";

    private static readonly string ReasonHold = JsonSerializer.Serialize(new[] { Reason });

    private const string DeleteSagaRowsSql = $"DELETE FROM {WolverineTables.Schema}.{WolverineTables.AgentRunSagaTable} WHERE id = ANY({{0}})";

    public static async Task<RecoveredRuns> RecoverAsync(PowerLoomDbContext db, IReadOnlyList<string> liveTaskIds, CancellationToken cancellation)
    {
        var live = liveTaskIds.ToArray();
        var stale = await FailStaleRunsAsync(db, live, cancellation);
        var ranTaskIds = stale.Select(run => run.ItemId).ToHashSet();
        var running = await RunningTasksAsync(db, live, cancellation);

        foreach (var task in running)
        {
            task.HeldBy = ranTaskIds.Contains(task.Id) ? ReasonHold : NoHold;
            await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, TaskEnding.Actor, null, cancellation);
        }

        await DeleteSagaRowsAsync(db, running.Select(task => task.Id).ToArray(), cancellation);

        var repaired = await ReleaseNeverRunHoldsAsync(db, cancellation);

        return new RecoveredRuns(stale.Select(run => run.Id).ToList(), running, repaired);
    }

    // The repair for the tasks the first version of this recovery held: an open task that carries the interrupted reason and has no run
    // at all was never started, so the reason is wrong and nothing would ever clear it (user report, VR-006 and VR-007). Runs on every
    // start and finds nothing once they are cleared; a task whose run was cut short keeps its reason.
    public static async Task<List<LocalItem>> ReleaseNeverRunHoldsAsync(PowerLoomDbContext db, CancellationToken cancellation)
    {
        var held = await db.LocalItems
            .Where(item => item.Status == ItemStatus.Open && EF.Functions.JsonContains(item.HeldBy, ReasonHold) && !db.AgentRuns.Any(run => run.ItemId == item.Id))
            .ToListAsync(cancellation);

        foreach (var task in held)
        {
            task.HeldBy = WithoutReason(task.HeldBy);
        }

        await db.SaveChangesAsync(cancellation);

        return held;
    }

    // Another hold on the task (a provider's limit) stays.
    private static string WithoutReason(string heldBy)
    {
        var others = (JsonSerializer.Deserialize<List<string>>(heldBy) ?? []).Where(hold => hold != Reason);

        return JsonSerializer.Serialize(others);
    }

    // The dispatch skips a task while its run's saga row exists, and the stopped runner never sends the callback that ends it: without
    // this the task stays hidden until the row is stale (the run's time limit plus margin), so a once-a-day pick-up would miss it.
    private static Task DeleteSagaRowsAsync(PowerLoomDbContext db, string[] taskIds, CancellationToken cancellation)
    {
        return db.Database.ExecuteSqlRawAsync(DeleteSagaRowsSql, [taskIds], cancellation);
    }

    private static async Task<List<AgentRun>> FailStaleRunsAsync(PowerLoomDbContext db, string[] live, CancellationToken cancellation)
    {
        var runs = await db.AgentRuns.Where(run => run.Outcome == RunOutcome.Running && (run.ItemId == null || !live.Contains(run.ItemId))).ToListAsync(cancellation);

        foreach (var run in runs)
        {
            run.Outcome = RunOutcome.Failed;
            run.Error = Reason;
            run.EndedAt = DateTime.UtcNow;
        }

        await db.SaveChangesAsync(cancellation);

        return runs;
    }

    private static Task<List<LocalItem>> RunningTasksAsync(PowerLoomDbContext db, string[] live, CancellationToken cancellation)
    {
        return db.LocalItems.Where(item => item.Assignee.StartsWith("agent:") && item.Status == ItemStatus.InProgress && !live.Contains(item.Id)).ToListAsync(cancellation);
    }
}
