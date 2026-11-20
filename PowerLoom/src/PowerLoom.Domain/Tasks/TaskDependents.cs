using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Tasks;

// A task that finished done releases the tasks held only for it (KI-016): a blocked task that lists it in data.dependsOn, is held
// by that wait and has no other open dependency goes back to open without a hold, so the dispatcher starts it instead of a person
// having to Re-run it.
public static partial class TaskDependents
{
    // Only a hold the waiting writer wrote ("Waiting for X" or "<reason>: waiting for X"): a task blocked by a failure, a budget
    // stop or a person keeps its own reason and stays blocked.
    [GeneratedRegex("waiting for", RegexOptions.IgnoreCase)]
    private static partial Regex WaitingHold();

    public static async Task<List<string>> ReleaseAsync(PowerLoomDbContext db, string doneTaskId, string actor, long? runId, CancellationToken cancellation)
    {
        var waiting = await WaitingForAsync(db, doneTaskId, cancellation);
        var released = new List<string>();

        foreach (var task in waiting)
        {
            if (!await IsReleasableAsync(db, task, doneTaskId, cancellation))
                continue;

            task.HeldBy = "[]";
            await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, actor, runId, cancellation);
            released.Add(task.Id);
        }

        return released;
    }

    private static Task<List<LocalItem>> WaitingForAsync(PowerLoomDbContext db, string doneTaskId, CancellationToken cancellation)
    {
        return db.LocalItems
            .FromSql($"select * from local_item where data -> 'dependsOn' @> jsonb_build_array({doneTaskId}::text)")
            .Where(item => item.Status == ItemStatus.Blocked)
            .ToListAsync(cancellation);
    }

    private static async Task<bool> IsReleasableAsync(PowerLoomDbContext db, LocalItem task, string doneTaskId, CancellationToken cancellation)
    {
        if (!IsHeldByWaitingFor(task, doneTaskId))
            return false;

        return (await TaskDependencies.OpenDependenciesAsync(db, task, cancellation)).All(id => id == task.Id);
    }

    private static bool IsHeldByWaitingFor(LocalItem task, string doneTaskId)
    {
        var holds = JsonSerializer.Deserialize<List<string>>(task.HeldBy) ?? [];

        return holds.Any(reason => WaitingHold().IsMatch(reason) && reason.Contains(doneTaskId));
    }
}
