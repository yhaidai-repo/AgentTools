using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Status.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Status.Probes;

// The agent tasks a schedule made (their data names the schedule) that are still open, older than `olderThan`, with no run at all.
public sealed class StalledScheduledTasksProbe(PowerLoomDbContext db)
{
    private const int MostListed = 20;

    public Task<List<StalledScheduledTask>> ReadAsync(DateTimeOffset olderThan, string? vault, CancellationToken cancellation)
    {
        return db.Database.SqlQuery<StalledScheduledTask>($"""
            select i.id as "Id", i.kind as "Kind", i.vault as "Vault", i.created_at as "CreatedAt"
            from local_item i
            where ({vault}::text is null or i.vault = {vault}) and i.status = 'open' and i.assignee like 'agent:%' and i.created_at < {olderThan}
                and (i.data->>'createdBy' = 'schedule' or i.data->>'scheduleId' is not null)
                and not exists (select 1 from agent_run r where r.item_id = i.id)
            order by i.created_at
            limit {MostListed}
            """).ToListAsync(cancellation);
    }
}
