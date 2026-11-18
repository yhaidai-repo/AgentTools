using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup.Cleaners;

// The vault's `run_tool_call` rows (each tool call's outcome) past Configuration's tool call retention; like the tool call log they never outlive the
// outside reads, so a shorter outside log's days apply.
public sealed class RunToolCallsCleaner(PowerLoomDbContext db, LogRetentionStore retention) : DueRowsCleaner
{
    public const string StoreName = "run-tool-calls";

    public override string Store => StoreName;

    protected override async Task<int> RetentionDaysAsync(CleanupContext context, CancellationToken cancellation)
    {
        var days = await retention.ReadAsync(cancellation);

        return Math.Min(days.ToolCallDays, days.DataAccessDays);
    }

    protected override string TargetOf(DateTimeOffset cutoff) => $"run_tool_call rows called before {cutoff:yyyy-MM-dd}";

    protected override async Task<RowsDue> MeasureAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var rows = await db.Database.SqlQuery<RowsDue>($"""
            select count(*)::int as "Rows", coalesce(sum(pg_column_size(c.*)), 0)::bigint as "Bytes"
            from run_tool_call c
            where c.vault = {vault} and c.called_at < {cutoff}
            """).ToListAsync(cancellation);

        return rows.Single();
    }

    protected override Task<int> DeleteAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation) =>
        db.Database.ExecuteSqlAsync($"""
            delete from run_tool_call
            where vault = {vault} and called_at < {cutoff}
            """, cancellation);
}
