using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Tasks;

// The agent-runner's status changes run one at a time per task: the task's row is locked for the transaction, so a repeated or
// concurrent call reads the status the first one left, and a late call from an earlier run finds the task claimed again.
public static class TaskLocks
{
    public static async Task<LocalItem?> LockAsync(PowerLoomDbContext db, string taskId, CancellationToken cancellation)
    {
        var rows = await db.LocalItems.FromSql($"select * from local_item where id = {taskId} for update").ToListAsync(cancellation);

        return rows.SingleOrDefault();
    }

    // Holds the row of an item already read until the transaction ends, then reads it again: what another writer did meanwhile shows.
    public static async Task LockAndReloadAsync(PowerLoomDbContext db, LocalItem item, CancellationToken cancellation)
    {
        await db.Database.ExecuteSqlAsync($"select 1 from local_item where id = {item.Id} for update", cancellation);
        await db.Entry(item).ReloadAsync(cancellation);
    }

    // False when the call names a run and a later run of the task exists: the task was handed out again, so the call is stale.
    public static async Task<bool> IsLatestRunAsync(PowerLoomDbContext db, string taskId, long? runId, CancellationToken cancellation)
    {
        if (runId is null)
            return true;

        var latest = await db.AgentRuns.Where(run => run.ItemId == taskId).MaxAsync(run => (long?)run.Id, cancellation);

        return latest is null || latest == runId;
    }
}
