using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Tasks;

// At the agent-runner's start: runs still `running` belonged to a process that is gone. They fail visibly and their tasks go back
// to open (the reason on the task), so the dispatcher hands them out again. A task in `liveTaskIds` (the runner is running it
// now) keeps its run; at a cold start there is none.
public static class InterruptedRecovery
{
    public const string Reason = "Interrupted: the agent-runner stopped during the run";

    public static async Task<RecoveredRuns> RecoverAsync(PowerLoomDbContext db, IReadOnlyList<string> liveTaskIds, CancellationToken cancellation)
    {
        var live = liveTaskIds.ToArray();
        var stale = await FailStaleRunsAsync(db, live, cancellation);
        var running = await RunningTasksAsync(db, live, cancellation);

        foreach (var task in running)
        {
            task.HeldBy = JsonSerializer.Serialize(new[] { Reason });
            await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, TaskEnding.Actor, null, cancellation);
        }

        return new RecoveredRuns(stale, running);
    }

    private static async Task<List<long>> FailStaleRunsAsync(PowerLoomDbContext db, string[] live, CancellationToken cancellation)
    {
        var runs = await db.AgentRuns.Where(run => run.Outcome == RunOutcome.Running && (run.ItemId == null || !live.Contains(run.ItemId))).ToListAsync(cancellation);

        foreach (var run in runs)
        {
            run.Outcome = RunOutcome.Failed;
            run.Error = Reason;
            run.EndedAt = DateTime.UtcNow;
        }

        await db.SaveChangesAsync(cancellation);

        return runs.Select(run => run.Id).ToList();
    }

    private static Task<List<LocalItem>> RunningTasksAsync(PowerLoomDbContext db, string[] live, CancellationToken cancellation)
    {
        return db.LocalItems.Where(item => item.Assignee.StartsWith("agent:") && item.Status == ItemStatus.InProgress && !live.Contains(item.Id)).ToListAsync(cancellation);
    }
}
