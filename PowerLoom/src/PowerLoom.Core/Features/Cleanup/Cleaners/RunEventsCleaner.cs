using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup.Cleaners;

// The per-tool trace of the vault's successful runs (`agent_usage.run_event`) past the buffer; `usage_record` (tokens,
// cost) and `agent_run` stay, so the statistics do. A run belongs to the vault through its PBI or its task. This is the
// only thing that deletes a vault's successful runs' events: the agent-runner no longer purges them on its own clock.
// FailedRunEventsCleaner has the other runs' events and UnattributedRunEventsCleaner those no vault owns.
public sealed class RunEventsCleaner(PowerLoomDbContext db) : DueRowsCleaner
{
    public const string StoreName = "run-events";

    public override string Store => StoreName;

    protected override Task<int> RetentionDaysAsync(CleanupContext context, CancellationToken cancellation) => Task.FromResult(context.Settings.RunEventDays);

    protected override string TargetOf(DateTimeOffset cutoff) => $"run_event rows of success runs ended before {cutoff:yyyy-MM-dd}";

    protected override async Task<RowsDue> MeasureAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var rows = await db.Database.SqlQuery<RowsDue>($"""
            select count(*)::int as "Rows", coalesce(sum(pg_column_size(e.*)), 0)::bigint as "Bytes"
            from agent_usage.run_event e
            join agent_usage.usage_record r on r.run_id = e.run_id
            where r.outcome = 'success' and r.ended_at < {cutoff}
              and exists (select 1 from agent_run a left join work_item w on w.ado_id = a.pbi_id left join local_item i on i.id = a.item_id
                          where a.id::text = e.run_id and coalesce(w.vault, i.vault) = {vault})
            """).ToListAsync(cancellation);

        return rows.Single();
    }

    protected override Task<int> DeleteAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation) =>
        db.Database.ExecuteSqlAsync($"""
            delete from agent_usage.run_event e
            using agent_usage.usage_record r
            where r.run_id = e.run_id and r.outcome = 'success' and r.ended_at < {cutoff}
              and exists (select 1 from agent_run a left join work_item w on w.ado_id = a.pbi_id left join local_item i on i.id = a.item_id
                          where a.id::text = e.run_id and coalesce(w.vault, i.vault) = {vault})
            """, cancellation);
}
