using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Vaults.WorkHours.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Vaults.WorkHours;

// The time zone each vault's schedules run in, the one place the cleanup and the vault review read it from: the zone the user chose in the
// vault's Work hours, this PC's zone while they chose none (WorkHoursDefaults).
public static class VaultZones
{
    public static async Task<List<VaultZone>> ReadAsync(PowerLoomDbContext db, HostTimeZone host, CancellationToken cancellation)
    {
        var vaults = await VaultWorkHoursAsync(db, cancellation);

        return vaults.Select(vault => new VaultZone(vault.Vault, WorkHoursDefaults.ZoneOf(Saved(vault), host))).ToList();
    }

    // A vault the list doesn't hold (removed, or added since it was read) is read in this PC's zone, as one that chose none.
    public static string ZoneOf(IReadOnlyList<VaultZone> zones, string vault, HostTimeZone host) => zones.FirstOrDefault(zone => zone.Vault == vault)?.TimeZone ?? host.Id;

    /// <summary>The zone the agents' schedules are read in: agents are shared by every vault, so it is the first vault's (by name) zone, this PC's while there is no vault.</summary>
    public static async Task<string> AgentZoneAsync(PowerLoomDbContext db, HostTimeZone host, CancellationToken cancellation) => AgentZoneOf(await ReadAsync(db, host, cancellation), host);

    public static string AgentZoneOf(IReadOnlyList<VaultZone> zones, HostTimeZone host) => zones.FirstOrDefault()?.TimeZone ?? host.Id;

    private static WorkHoursSettings? Saved(VaultWorkHours vault) => vault.Settings is null ? null : GlobalSettings.Parse<WorkHoursSettings>(vault.Settings);

    private static Task<List<VaultWorkHours>> VaultWorkHoursAsync(PowerLoomDbContext db, CancellationToken cancellation) =>
        db.Database.SqlQuery<VaultWorkHours>($"""
            select v.name as "Vault", c.value::text as "Settings"
            from vault v
            left join config c on c.key = 'vault:' || v.name || ':' || {WorkHoursSettingsStore.SettingsKey}
            where v.removed_at is null
            order by v.name
            """).ToListAsync(cancellation);
}
