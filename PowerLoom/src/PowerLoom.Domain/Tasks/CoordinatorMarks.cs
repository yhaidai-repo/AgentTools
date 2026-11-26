using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Tasks;

// What a re-run forgets of the marks an Auto orchestrated flow's wake-up keeps (ItemData.CoordinatorSeenKey and the wake keys).
public static class CoordinatorMarks
{
    // The re-opened task's own marks: a blocked task that was re-run is new to its Coordinator.
    public static string? WithoutOwn(string? data)
    {
        var unseen = ItemDataEdits.Without(data, ItemData.CoordinatorSeenKey);
        var unwoken = ItemDataEdits.Without(unseen, ItemData.CoordinatorWakesKey);

        return ItemDataEdits.Without(unwoken, ItemData.CoordinatorEntryWakesKey);
    }

    // A re-run of an execution's entry, which is the execution's target task, shows it everything that waits again: what its earlier runs
    // saw and were woken for is forgotten. A re-run of any other task changes nothing here.
    public static async Task ForgetOfEntryAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        if (task.FlowExecutionId is not { } executionId)
            return;

        await db.Database.ExecuteSqlAsync($"""
            update local_item set data = data - {ItemData.CoordinatorSeenKey} - {ItemData.CoordinatorWakesKey}
            where exists (select 1 from flow_execution execution where execution.id = {executionId} and execution.target_item_id = {task.Id})
                and coalesce(data->{ItemData.CoordinatorSeenKey}, data->{ItemData.CoordinatorWakesKey}) is not null
                and (flow_execution_id = {executionId} or (flow_execution_id is null and parent_id in (select id from local_item where flow_execution_id = {executionId})))
            """, cancellation);
    }
}
