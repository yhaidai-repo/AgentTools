using Microsoft.EntityFrameworkCore;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup;

// One cleanup per vault, daily at 03:00 UTC, when no agent is at work on the PC; and an hourly look at the storage of
// each vault that has a limit.
public sealed class CleanupCronSource(IServiceScopeFactory scopes) : ICronSource
{
    public const string Cron = "0 3 * * *";
    public const string LimitCron = "30 * * * *";

    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var vaults = await db.Vaults.AsNoTracking().Where(vault => vault.RemovedAt == null).OrderBy(vault => vault.Name).Select(vault => vault.Name).ToListAsync(cancellation);
        var limited = await VaultsWithLimitAsync(db, cancellation);
        var cleanups = vaults.Select(vault => new CronEntry($"cleanup:{vault}", Cron, new CleanUpArtefacts(vault)));
        var limits = limited.Select(vault => new CronEntry($"cleanup-limit:{vault}", LimitCron, new CheckStorageLimit(vault)));

        return cleanups.Concat(limits).ToList();
    }

    private static Task<List<string>> VaultsWithLimitAsync(PowerLoomDbContext db, CancellationToken cancellation) =>
        db.Database.SqlQuery<string>($"""
            select v.name as "Value"
            from vault v
            join config c on c.key = 'vault:' || v.name || ':' || {CleanupSettingsStore.SettingsKey}
            where v.removed_at is null and (c.value->>'storageLimitMb')::int > 0
            order by v.name
            """).ToListAsync(cancellation);
}
