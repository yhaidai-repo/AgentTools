using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup.Cleaners;

// Wolverine's dead letters (`powerloom.wolverine_dead_letters`) sent before the dead letter retention. They belong to the
// whole PowerLoom, so this is a global pass like the unattributed run events: it runs in every vault's cleanup, the
// first real run takes what is due and the rest find nothing. A run takes at most MaxRowsPerRun, oldest first, and the
// next cleanup takes the rest.
public sealed class DeadLettersCleaner(PowerLoomDbContext db, LogRetentionStore retention) : DueRowsCleaner
{
    public const string StoreName = "dead-letters";
    public const int MaxRowsPerRun = 5000;

    public override string Store => StoreName;

    protected override async Task<int> RetentionDaysAsync(CleanupContext context, CancellationToken cancellation) => (await retention.ReadAsync(cancellation)).DeadLetterDays;

    protected override string TargetOf(DateTimeOffset cutoff) => $"dead letters sent before {cutoff:yyyy-MM-dd}";

    protected override async Task<RowsDue> MeasureAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var rows = await db.Database.SqlQuery<RowsDue>($"""
            select count(*)::int as "Rows", coalesce(sum(pg_column_size(d.*)), 0)::bigint as "Bytes"
            from (select * from powerloom.wolverine_dead_letters where sent_at < {cutoff} order by sent_at limit {MaxRowsPerRun}) d
            """).ToListAsync(cancellation);

        return rows.Single();
    }

    protected override Task<int> DeleteAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation) =>
        db.Database.ExecuteSqlAsync($"""
            delete from powerloom.wolverine_dead_letters
            where id in (select id from powerloom.wolverine_dead_letters where sent_at < {cutoff} order by sent_at limit {MaxRowsPerRun})
            """, cancellation);
}
