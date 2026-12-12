using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Runs;

namespace PowerLoom.Features.Cleanup.Cleaners;

// The sync and pull-request job runs (`agent_run` rows of the vault jobs, one per sync tick) once they ended and started
// more than RetentionDays ago, whatever their outcome. They belong to no vault, so this is a global pass: it runs in every
// vault's cleanup, the first real run takes what is due and the rest find nothing. A run takes at most MaxRowsPerRun,
// oldest first, and the next cleanup takes the rest. A run that recorded a status change stays: `status_history` points at it.
public sealed class JobRunsCleaner(PowerLoomDbContext db) : DueRowsCleaner
{
    public const string StoreName = "job-runs";
    public const int RetentionDays = 30;
    public const int MaxRowsPerRun = 5000;

    private static readonly string[] Stages = [JobStages.Sync, JobStages.PullRequests];

    public override string Store => StoreName;

    protected override Task<int> RetentionDaysAsync(CleanupContext context, CancellationToken cancellation) => Task.FromResult(RetentionDays);

    protected override string TargetOf(DateTimeOffset cutoff) => $"sync and pull request job runs started before {cutoff:yyyy-MM-dd}";

    protected override async Task<RowsDue> MeasureAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var rows = await db.Database.SqlQuery<RowsDue>($"""
            select count(*)::int as "Rows", coalesce(sum(pg_column_size(r.*)), 0)::bigint as "Bytes"
            from (select * from agent_run j where j.stage = any({Stages}) and j.ended_at is not null and j.started_at < {cutoff} and not exists (select 1 from status_history h where h.run_id = j.id) order by j.started_at limit {MaxRowsPerRun}) r
            """).ToListAsync(cancellation);

        return rows.Single();
    }

    protected override Task<int> DeleteAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation) =>
        db.Database.ExecuteSqlAsync($"""
            delete from agent_run
            where id in (select j.id from agent_run j where j.stage = any({Stages}) and j.ended_at is not null and j.started_at < {cutoff} and not exists (select 1 from status_history h where h.run_id = j.id) order by j.started_at limit {MaxRowsPerRun})
            """, cancellation);
}
