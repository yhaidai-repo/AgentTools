using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup.Cleaners;

// The vault's `data_access` rows of reads outside PowerLoom (SQL, Azure, Confluence, ADO, ...) past Configuration's
// outside reads retention. Counts only, no data (user decision 2026-10-13: every outside read stays traceable).
public sealed class OutsideReadsLogCleaner(PowerLoomDbContext db, LogRetentionStore retention) : DueRowsCleaner
{
    public const string StoreName = "outside-reads-log";

    public override string Store => StoreName;

    protected override async Task<int> RetentionDaysAsync(CleanupContext context, CancellationToken cancellation) => (await retention.ReadAsync(cancellation)).DataAccessDays;

    protected override string TargetOf(DateTimeOffset cutoff) => $"data_access rows of outside reads started before {cutoff:yyyy-MM-dd}";

    protected override async Task<RowsDue> MeasureAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var rows = await db.Database.SqlQuery<RowsDue>($"""
            select count(*)::int as "Rows", coalesce(sum(pg_column_size(d.*)), 0)::bigint as "Bytes"
            from data_access d
            where d.vault = {vault} and d.started_at < {cutoff} and d.kind = any({OutsideAccessKinds.All})
            """).ToListAsync(cancellation);

        return rows.Single();
    }

    protected override Task<int> DeleteAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation) =>
        db.Database.ExecuteSqlAsync($"""
            delete from data_access
            where vault = {vault} and started_at < {cutoff} and kind = any({OutsideAccessKinds.All})
            """, cancellation);
}
