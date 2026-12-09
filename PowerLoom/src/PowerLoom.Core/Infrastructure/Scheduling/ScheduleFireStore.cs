using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Infrastructure.Scheduling;

// The occurrence each catch-up cron line (CronEntry.CatchUpFrom) last published, in PowerLoom's `config` table under
// `schedule-fired:<key>`: what lets a tick tell a missed occurrence from one already run, across restarts.
public sealed class ScheduleFireStore(PowerLoomDbContext db)
{
    private const string KeyPrefix = "schedule-fired:";

    public async Task<IReadOnlyDictionary<string, DateTimeOffset>> LastFiredAsync(CancellationToken cancellation)
    {
        var rows = await db.Configs.AsNoTracking().Where(row => row.Key.StartsWith(KeyPrefix)).Select(row => new { row.Key, row.Value }).ToListAsync(cancellation);

        return rows.ToDictionary(row => row.Key[KeyPrefix.Length..], row => JsonSerializer.Deserialize<DateTimeOffset>(row.Value));
    }

    public Task RecordAsync(string key, DateTimeOffset occurrence, CancellationToken cancellation)
    {
        return GlobalSettings.SaveAsync(db, KeyPrefix + key, occurrence, cancellation);
    }

    public Task ForgetAsync(string key, CancellationToken cancellation)
    {
        return db.Configs.Where(row => row.Key == KeyPrefix + key).ExecuteDeleteAsync(cancellation);
    }
}
