using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows.Coordinator;

// The entry of an Auto orchestrated execution waits for the tasks it called. When something in the execution would wait for a person (a
// worker's question, a person's task, a blocked worker task) that no going or successful run of the Coordinator has seen, the entry may
// start anyway: the dispatcher then lets the execution's own items hold it neither as dependencies nor as items for a person
// (TaskValidation), and its run is shown what waits (CoordinatorClaim). Everything else that holds a task holds the entry as before.
// Each claim made so is noted before the runner is asked (RecordAsync), which bounds the runs per item and per execution whatever a run
// does (CoordinatorCaps).
public static class CoordinatorWake
{
    /// <summary>What wakes the task now; none for any task that isn't such an entry, or has nothing new to see.</summary>
    public static async Task<CoordinatorWakeUp> CheckAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        var execution = await CoordinatorScope.OfEntryTaskAsync(db, task, cancellation);

        if (execution is null)
            return CoordinatorWakeUp.None;

        var unseen = await CoordinatorItems.UnseenAsync(db, execution, cancellation);

        if (unseen.Count == 0)
            return CoordinatorWakeUp.None;

        var runs = await RunsOfAsync(db, task.Id, cancellation);
        var entryWakes = ItemData.LongsOf(task.Data, ItemData.CoordinatorEntryWakesKey);

        if (!CoordinatorCaps.HasWakeLeft(entryWakes, runs.Latest, CoordinatorCaps.MaxWakesPerExecution))
            return CoordinatorWakeUp.None with { WaitsForPerson = [CoordinatorCaps.ExecutionWaitsReason(task.Id)] };

        return WakeUpFor(execution, unseen, runs);
    }

    // Noted at the runs there are before the runner makes the claimed task's run, so the note counts once a run follows it.
    public static async Task RecordAsync(PowerLoomDbContext db, string taskId, CoordinatorWakeUp wakeUp, CancellationToken cancellation)
    {
        if (wakeUp.WaivedExecution is null)
            return;

        await NoteAsync(db, wakeUp.ItemIds, ItemData.CoordinatorWakesKey, wakeUp.Runs.LatestUnlimited, cancellation);
        await NoteAsync(db, [taskId], ItemData.CoordinatorEntryWakesKey, wakeUp.Runs.Latest, cancellation);
    }

    private static CoordinatorWakeUp WakeUpFor(CoordinatedExecution execution, List<CoordinatorUnseenItem> unseen, CoordinatorEntryRuns runs)
    {
        var byWakeLeft = unseen.ToLookup(item => CoordinatorCaps.HasWakeLeft(item.Wakes, runs.LatestUnlimited, CoordinatorCaps.MaxWakesPerItem), item => item.Id);
        var due = byWakeLeft[true].ToList();
        var spent = byWakeLeft[false].ToList();
        var waits = spent.Count > 0 ? new List<string> { CoordinatorCaps.ItemsWaitReason(spent, execution.EntryTaskId) } : [];

        return new CoordinatorWakeUp(due.Count > 0 ? execution.ExecutionId : null, due, runs, waits);
    }

    // A usage limit's stop is left out of the items' count: the provider did not let that run work on them.
    private static async Task<CoordinatorEntryRuns> RunsOfAsync(PowerLoomDbContext db, string taskId, CancellationToken cancellation)
    {
        var ofTask = db.AgentRuns.Where(run => run.ItemId == taskId);
        var latest = await ofTask.MaxAsync(run => (long?)run.Id, cancellation);
        var latestUnlimited = await ofTask.Where(run => run.Outcome != RunOutcome.RateLimited).MaxAsync(run => (long?)run.Id, cancellation);

        return new CoordinatorEntryRuns(latest ?? 0, latestUnlimited ?? 0);
    }

    // One statement on the current rows; a run already noted is not noted twice.
    private static Task NoteAsync(PowerLoomDbContext db, IReadOnlyList<string> itemIds, string key, long runId, CancellationToken cancellation)
    {
        var ids = itemIds.ToArray();

        return db.Database.ExecuteSqlAsync($"""
            update local_item set data = jsonb_set(coalesce(data, jsonb_build_object()), array[{key}], coalesce(data->{key}, jsonb_build_array()) || to_jsonb({runId}))
            where id = any({ids}) and not coalesce(data->{key} @> to_jsonb({runId}), false)
            """, cancellation);
    }
}
