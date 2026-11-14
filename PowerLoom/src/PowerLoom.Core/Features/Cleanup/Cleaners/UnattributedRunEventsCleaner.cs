using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup.Cleaners;

// The run events no vault owns, whatever the run's outcome: a run with no PBI or task (a vault job, a chat), one whose PBI or
// task is gone, one of a vault that was removed (its cleanup no longer runs), and events of a run that has no row at all. No vault's cleanup would ever
// reach them, so this is a global pass on Configuration's log retention: it runs in every vault's cleanup, the first real run
// takes everything due and the rest find nothing (a dry run lists the same rows in each vault's report).
public sealed class UnattributedRunEventsCleaner(PowerLoomDbContext db, LogRetentionStore retention) : DueRowsCleaner
{
    public const string StoreName = "unattributed-run-events";

    public override string Store => StoreName;

    protected override async Task<int> RetentionDaysAsync(CleanupContext context, CancellationToken cancellation) => (await retention.ReadAsync(cancellation)).UnattributedRunEventDays;

    protected override string TargetOf(DateTimeOffset cutoff) => $"run_event rows of runs no vault owns, recorded before {cutoff:yyyy-MM-dd}";

    protected override async Task<RowsDue> MeasureAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var rows = await db.Database.SqlQuery<RowsDue>($"""
            select count(*)::int as "Rows", coalesce(sum(pg_column_size(e.*)), 0)::bigint as "Bytes"
            from agent_usage.run_event e
            where e.at < {cutoff}
              and not exists (select 1 from agent_run a left join work_item w on w.ado_id = a.pbi_id left join local_item i on i.id = a.item_id
                              join vault v on v.name = coalesce(w.vault, i.vault) and v.removed_at is null
                              where a.id::text = e.run_id)
            """).ToListAsync(cancellation);

        return rows.Single();
    }

    protected override Task<int> DeleteAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation) =>
        db.Database.ExecuteSqlAsync($"""
            delete from agent_usage.run_event e
            where e.at < {cutoff}
              and not exists (select 1 from agent_run a left join work_item w on w.ado_id = a.pbi_id left join local_item i on i.id = a.item_id
                              join vault v on v.name = coalesce(w.vault, i.vault) and v.removed_at is null
                              where a.id::text = e.run_id)
            """, cancellation);
}
