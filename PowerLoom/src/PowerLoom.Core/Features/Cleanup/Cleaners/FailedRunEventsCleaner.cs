using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup.Cleaners;

// The per-tool trace (`agent_usage.run_event`) of the vault's runs that did not succeed (failed, blocked, aborted) or never
// recorded their end, past the longer buffer for them. RunEventsCleaner has the successful runs'. A run belongs to the
// vault through its PBI or its task.
public sealed class FailedRunEventsCleaner(PowerLoomDbContext db) : DueRowsCleaner
{
    public const string StoreName = "failed-run-events";

    public override string Store => StoreName;

    protected override Task<int> RetentionDaysAsync(CleanupContext context, CancellationToken cancellation) => Task.FromResult(context.Settings.FailedRunEventDays);

    protected override string TargetOf(DateTimeOffset cutoff) => $"run_event rows of runs that did not succeed, ended before {cutoff:yyyy-MM-dd}";

    protected override async Task<RowsDue> MeasureAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var rows = await db.Database.SqlQuery<RowsDue>($"""
            select count(*)::int as "Rows", coalesce(sum(pg_column_size(e.*)), 0)::bigint as "Bytes"
            from agent_usage.run_event e
            left join agent_usage.usage_record r on r.run_id = e.run_id
            where (r.run_id is null or r.outcome <> 'success') and coalesce(r.ended_at, e.at) < {cutoff}
              and exists (select 1 from agent_run a left join work_item w on w.ado_id = a.pbi_id left join local_item i on i.id = a.item_id
                          where a.id::text = e.run_id and coalesce(w.vault, i.vault) = {vault})
            """).ToListAsync(cancellation);

        return rows.Single();
    }

    protected override Task<int> DeleteAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation) =>
        db.Database.ExecuteSqlAsync($"""
            delete from agent_usage.run_event d
            where (d.run_id, d.seq) in (
                select e.run_id, e.seq
                from agent_usage.run_event e
                left join agent_usage.usage_record r on r.run_id = e.run_id
                where (r.run_id is null or r.outcome <> 'success') and coalesce(r.ended_at, e.at) < {cutoff}
                  and exists (select 1 from agent_run a left join work_item w on w.ado_id = a.pbi_id left join local_item i on i.id = a.item_id
                              where a.id::text = e.run_id and coalesce(w.vault, i.vault) = {vault}))
            """, cancellation);
}
