using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup.Cleaners;

// The vault's `data_access` rows of the runs' own tool calls (repos, docs, web, the sandbox, PowerLoom's tools; the bulk
// of the log) past Configuration's tool call retention. The outside reads are the next store's. The tool calls never
// outlive the outside reads: with the outside log set shorter, its days apply.
public sealed class ToolCallLogCleaner(PowerLoomDbContext db, LogRetentionStore retention) : DueRowsCleaner
{
    public const string StoreName = "tool-call-log";

    public override string Store => StoreName;

    protected override async Task<int> RetentionDaysAsync(CleanupContext context, CancellationToken cancellation)
    {
        var days = await retention.ReadAsync(cancellation);

        return Math.Min(days.ToolCallDays, days.DataAccessDays);
    }

    protected override string TargetOf(DateTimeOffset cutoff) => $"data_access rows of tool calls started before {cutoff:yyyy-MM-dd}";

    protected override async Task<RowsDue> MeasureAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var rows = await db.Database.SqlQuery<RowsDue>($"""
            select count(*)::int as "Rows", coalesce(sum(pg_column_size(d.*)), 0)::bigint as "Bytes"
            from data_access d
            where d.vault = {vault} and d.started_at < {cutoff} and d.kind <> all({OutsideAccessKinds.All})
            """).ToListAsync(cancellation);

        return rows.Single();
    }

    protected override Task<int> DeleteAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation) =>
        db.Database.ExecuteSqlAsync($"""
            delete from data_access
            where vault = {vault} and started_at < {cutoff} and kind <> all({OutsideAccessKinds.All})
            """, cancellation);
}
