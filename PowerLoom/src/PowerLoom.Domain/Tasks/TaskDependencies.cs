using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Domain.Tasks;

// The items a task an agent created must wait for (`data.dependsOn`, chaining v2; user decision 2026-10-13): it starts
// once each is closed in any way. A cancelled or dismissed dependency releases it too, so nothing waits forever, unless a
// hand-off gates it: HandoffGates then decides how it may close (hand-off v1, user decision 2026-10-28).
public static class TaskDependencies
{
    private const string DependsOn = "dependsOn";

    private static readonly ItemStatus[] Unsettled = [ItemStatus.Open, ItemStatus.InProgress, ItemStatus.Blocked, ItemStatus.Draft];

    public static Task<List<string>> OpenDependenciesAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        return OpenDependenciesAsync(db, task, null, cancellation);
    }

    // `waivedExecution`: the items of that flow execution don't hold the task (an Auto orchestrated flow's Coordinator woken to resolve them).
    public static async Task<List<string>> OpenDependenciesAsync(PowerLoomDbContext db, LocalItem task, string? waivedExecution, CancellationToken cancellation)
    {
        var dependencies = ItemData.StringsOf(task.Data, DependsOn);

        if (dependencies.Count == 0)
            return [];

        return await db.LocalItems.AsNoTracking().WithoutFactProposals()
            .Where(item => dependencies.Contains(item.Id) && Unsettled.Contains(item.Status) && (waivedExecution == null || item.FlowExecutionId != waivedExecution))
            .OrderBy(item => item.Id).Select(item => item.Id).ToListAsync(cancellation);
    }
}
