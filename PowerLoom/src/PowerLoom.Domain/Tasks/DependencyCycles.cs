using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Domain.Tasks;

// Circles in what tasks wait for (`data.dependsOn`): a task that waits for one that waits for it would never start, so a run's wait
// that would close a circle is not written, and a circle that exists is named as a hold. One recursive query follows the chains.
public static class DependencyCycles
{
    // The Flow grid parses this text (packages/core deadlockReason.ts): change both together.
    public const string DeadlockPrefix = "Deadlock: ";

    // Real chains are a few hops; the cap keeps a loop in bad data from running long.
    private const int MaxHops = 20;

    private const string ItemId = @"[A-Z]+(?:-\d+)+";

    private static readonly Regex Deadlock = new($@"^{DeadlockPrefix}(?<task>{ItemId}) waits for (?<dependency>{ItemId}),");

    // The ids of `newIds` that wait for the task, directly or through others: the task can't wait for them.
    public static async Task<List<string>> ClosingIdsAsync(PowerLoomDbContext db, string taskId, IReadOnlyCollection<string> newIds, CancellationToken cancellation)
    {
        var reaching = await ReachingAsync(db, newIds, [taskId], cancellation);

        return newIds.Where(id => id == taskId || reaching.Contains(id)).Distinct().ToList();
    }

    // The candidates whose chain reaches any of the targets.
    public static async Task<List<string>> ReachingAsync(PowerLoomDbContext db, IReadOnlyCollection<string> candidateIds, IReadOnlyCollection<string> targetIds, CancellationToken cancellation)
    {
        var reached = await ReachAsync(db, candidateIds, targetIds, cancellation);

        return reached.Select(reach => reach.Origin).Distinct().ToList();
    }

    // The ids between `fromId` and `toId` on the shortest chain from the first to the second; empty when it is direct or there is none.
    public static async Task<List<string>> ChainAsync(PowerLoomDbContext db, string fromId, string toId, CancellationToken cancellation)
    {
        var reached = await ReachAsync(db, [fromId], [toId], cancellation);

        return reached.Count == 0 ? [] : reached[0].Path.Split(',').SkipLast(1).ToList();
    }

    public static string DeadlockReason(string taskId, string dependencyId, IReadOnlyList<string> chain)
    {
        var through = chain.Count == 0 ? "" : $" through {string.Join(", ", chain)}";

        return $"{DeadlockPrefix}{taskId} waits for {dependencyId}, and {dependencyId} waits for {taskId}{through}";
    }

    // What a run's output says about an item it named to wait for and the task doesn't wait for.
    public static string NotWaitingLine(string taskId, string droppedId) => $"Not waiting for {droppedId}: {droppedId} already waits for {taskId}, so they would wait on each other";

    // The dependency a hold of DeadlockReason names; null for any other hold.
    public static string? DeadlockDependencyOf(string reason)
    {
        var match = Deadlock.Match(reason);

        return match.Success ? match.Groups["dependency"].Value : null;
    }

    // Shortest chains first. A chain never visits an id twice, so a loop in the data ends before the cap.
    private static async Task<List<DependencyReach>> ReachAsync(PowerLoomDbContext db, IReadOnlyCollection<string> originIds, IReadOnlyCollection<string> targetIds, CancellationToken cancellation)
    {
        if (originIds.Count == 0 || targetIds.Count == 0)
            return [];

        var origins = originIds.ToArray();
        var targets = targetIds.ToArray();

        return await db.Database.SqlQuery<DependencyReach>($"""
            with recursive reach(origin, id, depth, path) as (
                select item.id, step.value, 1, array[step.value]
                from local_item item
                cross join lateral jsonb_array_elements_text(case when jsonb_typeof(item.data->'dependsOn') = 'array' then item.data->'dependsOn' else '[]'::jsonb end) as step(value)
                where item.id = any({origins})
                union all
                select reach.origin, step.value, reach.depth + 1, reach.path || step.value
                from reach
                join local_item item on item.id = reach.id
                cross join lateral jsonb_array_elements_text(case when jsonb_typeof(item.data->'dependsOn') = 'array' then item.data->'dependsOn' else '[]'::jsonb end) as step(value)
                where reach.depth < {MaxHops} and not step.value = any(reach.path)
            )
            select origin as "Origin", array_to_string(path, ',') as "Path" from reach where id = any({targets}) order by depth
            """).ToListAsync(cancellation);
    }
}
