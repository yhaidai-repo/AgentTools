using System.Text.Json;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.RunOutputs;
using PowerLoom.Features.Tasks.SettleTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Tasks.SettleTask;

// Applies the decision how a committed run ends its task (user decisions 2026-10-25, 2026-10-28; PowerLoom's settleTask). The task
// waits for what its run created (user decision 2026-10-14): the ids join data.dependsOn, which the dispatcher checks before it
// starts again, and the task and the run say so. The run's line is written before the status changes, so a repeated call after a
// failure finds the line there (it keeps its first position) and finishes the rest.
public static class TaskSettling
{
    // The task's row is locked until the settlement is written. A task that is no longer in progress, or whose later run was
    // handed out again, is left alone (false); null when the task doesn't exist.
    public static async Task<bool?> SettleAsync(PowerLoomDbContext db, string taskId, SettleTaskRequest request, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var task = await TaskLocks.LockAsync(db, taskId, cancellation);

        if (task is null)
            return null;

        if (task.Status != ItemStatus.InProgress || !await TaskLocks.IsLatestRunAsync(db, taskId, request.RunId, cancellation))
            return false;

        await ApplyAsync(db, task, request, cancellation);
        await transaction.CommitAsync(cancellation);

        return true;
    }

    private static async Task ApplyAsync(PowerLoomDbContext db, LocalItem task, SettleTaskRequest request, CancellationToken cancellation)
    {

        switch (request.Kind)
        {
            case SettleKind.Budget:
                await KeepDependenciesAsync(db, task, request, cancellation);
                break;
            case SettleKind.Wait:
                await WaitAsync(db, task, request, cancellation);
                break;
            case SettleKind.Rerun:
                await RerunAsync(db, task, request, cancellation);
                break;
            case SettleKind.Partial:
                await KeepPartialResultsAsync(db, task, request, cancellation);
                break;
            default:
                await ReleaseAsync(db, task, request, cancellation);
                break;
        }
    }

    private static async Task KeepDependenciesAsync(PowerLoomDbContext db, LocalItem task, SettleTaskRequest request, CancellationToken cancellation)
    {
        var waitable = await WaitableIdsAsync(db, task, request, cancellation);

        task.Data = ItemDataEdits.WithDependsOn(task.Data, waitable.Kept);
        await db.SaveChangesAsync(cancellation);
    }

    private static async Task WaitAsync(PowerLoomDbContext db, LocalItem task, SettleTaskRequest request, CancellationToken cancellation)
    {
        var waitable = await WaitableIdsAsync(db, task, request, cancellation);

        if (waitable.Kept.Count == 0 && waitable.Dropped.Count > 0)
        {
            await BlockAsDeadlockedAsync(db, task, waitable.Dropped, cancellation);

            return;
        }

        var named = string.Join(", ", waitable.Kept);
        var waiting = string.IsNullOrWhiteSpace(request.Reason) ? $"Waiting for {named}" : $"{request.Reason}: waiting for {named}";

        await RunOutputLines.AppendAsync(db, request.RunId ?? 0, [waiting], cancellation);

        task.Data = ItemDataEdits.WithDependsOn(task.Data, waitable.Kept);
        task.HeldBy = JsonSerializer.Serialize(new[] { waiting });
        await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, TaskEnding.Actor, null, cancellation);
    }

    // An item that already waits for the task (directly or through others) is not written: the task and it would wait for each other and
    // neither would start. The run says so for each one it leaves out.
    private static async Task<WaitableIds> WaitableIdsAsync(PowerLoomDbContext db, LocalItem task, SettleTaskRequest request, CancellationToken cancellation)
    {
        var dropped = await DependencyCycles.ClosingIdsAsync(db, task.Id, request.Ids, cancellation);

        await RunOutputLines.AppendAsync(db, request.RunId ?? 0, dropped.Select(id => DependencyCycles.NotWaitingLine(task.Id, id)).ToList(), cancellation);

        var kept = await WithoutRedundantAsync(db, request, request.Ids.Where(id => !dropped.Contains(id)).ToList(), cancellation);

        return new WaitableIds(kept, dropped);
    }

    // A task that waits for a worker is woken when it closes, so what the worker waits for or asked is left out and shown on the worker.
    private static async Task<List<string>> WithoutRedundantAsync(PowerLoomDbContext db, SettleTaskRequest request, List<string> ids, CancellationToken cancellation)
    {
        var redundant = await RedundantWaits.DroppedAsync(db, ids, cancellation);

        await RunOutputLines.AppendAsync(db, request.RunId ?? 0, redundant.Select(RedundantWaits.Line).ToList(), cancellation);

        return ids.Where(id => redundant.All(wait => wait.Id != id)).ToList();
    }

    // Nothing is left to wait for, and nothing would ever start the task: it is blocked and the hold names the circle.
    private static async Task BlockAsDeadlockedAsync(PowerLoomDbContext db, LocalItem task, List<string> dropped, CancellationToken cancellation)
    {
        var reasons = new List<string>();

        foreach (var id in dropped)
            reasons.Add(DependencyCycles.DeadlockReason(task.Id, id, await DependencyCycles.ChainAsync(db, id, task.Id, cancellation)));

        task.HeldBy = JsonSerializer.Serialize(reasons);
        await ItemStatusChange.SetAsync(db, task, ItemStatus.Blocked, TaskEnding.Actor, null, cancellation);
    }

    // Everything the run named to wait for is closed already: the task goes back to open without a hold, so the dispatcher starts it
    // again and its next run reads what closed, instead of a person having to Re-run it.
    private static async Task ReleaseAsync(PowerLoomDbContext db, LocalItem task, SettleTaskRequest request, CancellationToken cancellation)
    {
        var released = $"Nothing to wait for: {string.Join(", ", request.Ids)} closed already; the task runs again";

        await ReopenAsync(db, task, request, released, cancellation);
    }

    // The one automatic re-run of a partial result: no attempt is counted, and the dispatcher starts it as any open task.
    // A count of 0 is a writer's own rerun (a regression with cases left): nothing is counted, so the next partial result is still the first.
    private static async Task RerunAsync(PowerLoomDbContext db, LocalItem task, SettleTaskRequest request, CancellationToken cancellation)
    {
        if (request.PartialResults is not > 0)
        {
            await ReopenAsync(db, task, request, "The run did part of the work: the task runs again to do the rest", cancellation);

            return;
        }

        task.Data = WithPartialResults(task, request);

        await ReopenAsync(db, task, request, "The run ended partial with nothing to wait for: the task runs once more to finish it", cancellation);
    }

    private static Task KeepPartialResultsAsync(PowerLoomDbContext db, LocalItem task, SettleTaskRequest request, CancellationToken cancellation)
    {
        task.Data = WithPartialResults(task, request);

        return db.SaveChangesAsync(cancellation);
    }

    private static string WithPartialResults(LocalItem task, SettleTaskRequest request)
    {
        return ItemDataEdits.With(task.Data, ItemData.PartialResultsKey, new { runId = request.RunId, count = request.PartialResults });
    }

    private static async Task ReopenAsync(PowerLoomDbContext db, LocalItem task, SettleTaskRequest request, string line, CancellationToken cancellation)
    {
        await RunOutputLines.AppendAsync(db, request.RunId ?? 0, [line], cancellation);

        task.HeldBy = "[]";
        await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, TaskEnding.Actor, null, cancellation);
    }
}
