using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup;

// One cleanup per vault, daily at 21:00 in the vault's own time zone (its Work hours zone, UTC when none is saved; user decision
// 2026-11-30), and an hourly look at the storage of each vault that has a limit. The PC may be off at 21:00: a missed cleanup runs once
// when PowerLoom is back (CatchUpFrom, the rule the flow and task schedules share), the hourly look just waits for the next hour.
public sealed class CleanupCronSource(IServiceScopeFactory scopes) : ICronSource
{
    public const string Cron = "0 21 * * *";
    public const string LimitCron = "30 * * * *";

    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var vaults = await VaultZonesAsync(db, cancellation);
        var limited = await VaultsWithLimitAsync(db, cancellation);
        var cleanups = vaults.Select(vault => new CronEntry($"cleanup:{vault.Vault}", Cron, new CleanUpArtefacts(vault.Vault), ZoneOf(vault), DateTimeOffset.MinValue));
        var limits = limited.Select(vault => new CronEntry($"cleanup-limit:{vault}", LimitCron, new CheckStorageLimit(vault)));

        return cleanups.Concat(limits).ToList();
    }

    // A zone PowerLoom can't read would never be due: that vault's cleanup runs in UTC instead.
    private static string? ZoneOf(VaultZone vault) => CronDue.IsValid(Cron, vault.TimeZone) ? vault.TimeZone : null;

    private static Task<List<VaultZone>> VaultZonesAsync(PowerLoomDbContext db, CancellationToken cancellation) =>
        db.Database.SqlQuery<VaultZone>($"""
            select v.name as "Vault", c.value->>'timeZone' as "TimeZone"
            from vault v
            left join config c on c.key = 'vault:' || v.name || ':' || {WorkHoursSettingsStore.SettingsKey}
            where v.removed_at is null
            order by v.name
            """).ToListAsync(cancellation);

    private static Task<List<string>> VaultsWithLimitAsync(PowerLoomDbContext db, CancellationToken cancellation) =>
        db.Database.SqlQuery<string>($"""
            select v.name as "Value"
            from vault v
            join config c on c.key = 'vault:' || v.name || ':' || {CleanupSettingsStore.SettingsKey}
            where v.removed_at is null and (c.value->>'storageLimitMb')::int > 0
            order by v.name
            """).ToListAsync(cancellation);
}
