using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup.Cleaners;

// The vault's failure reports (`run_failure_report`: what a run or chat saw fail and how it worked around it) past
// Configuration's outside reads retention, the one the log's hint names for them.
public sealed class FailureReportsCleaner(PowerLoomDbContext db, LogRetentionStore retention) : DueRowsCleaner
{
    public const string StoreName = "failure-reports";

    public override string Store => StoreName;

    protected override async Task<int> RetentionDaysAsync(CleanupContext context, CancellationToken cancellation) => (await retention.ReadAsync(cancellation)).DataAccessDays;

    protected override string TargetOf(DateTimeOffset cutoff) => $"run_failure_report rows created before {cutoff:yyyy-MM-dd}";

    protected override async Task<RowsDue> MeasureAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var rows = await db.Database.SqlQuery<RowsDue>($"""
            select count(*)::int as "Rows", coalesce(sum(pg_column_size(f.*)), 0)::bigint as "Bytes"
            from run_failure_report f
            where f.vault = {vault} and f.created_at < {cutoff}
            """).ToListAsync(cancellation);

        return rows.Single();
    }

    protected override Task<int> DeleteAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation) =>
        db.Database.ExecuteSqlAsync($"""
            delete from run_failure_report
            where vault = {vault} and created_at < {cutoff}
            """, cancellation);
}
