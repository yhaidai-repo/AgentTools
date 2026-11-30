using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Vaults.Add.Models;
using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Vaults.Add;

// When the vault review happens (user decision 2026-11-30: times are the user's own, not UTC, as the cleanup's 21:00): each vault's
// schedule creates its task at 21:00 in the vault's Work hours time zone, and the Vault review agent picks the tasks up at 21:15 in the
// zone of the vaults, so every vault's task starts that evening. A schedule has its zone saved with it; the agent is one for all vaults,
// so it takes the zone the vaults share, or the first vault's when they differ (the agent's Config says so). A vault that chose no zone
// has this PC's (user decision 2026-12-01), which is also the agent's zone while there is no vault.
public static class VaultReviewTime
{
    public const string TaskCron = "0 21 * * *";
    public const string PickUpCron = "15 21 * * *";
    public const string AgentId = "vault-review";

    /// <summary>The zone a vault's review schedule is read in: its Work hours zone, this PC's when it chose none.</summary>
    public static async Task<string> ZoneOfVaultAsync(PowerLoomDbContext db, HostTimeZone host, string vault, CancellationToken cancellation)
    {
        var zones = await VaultZones.ReadAsync(db, host, cancellation);

        return zones.FirstOrDefault(zone => zone.Vault == vault)?.TimeZone ?? host.Id;
    }

    /// <summary>The zone of the agent's daily pick-up and whether the vaults disagree on it.</summary>
    public static async Task<AgentZone> AgentZoneAsync(PowerLoomDbContext db, HostTimeZone host, CancellationToken cancellation)
    {
        return AgentZoneOf(await VaultZones.ReadAsync(db, host, cancellation), host);
    }

    public static AgentZone AgentZoneOf(IReadOnlyList<VaultZone> vaults, HostTimeZone host)
    {
        var zones = vaults.Select(vault => vault.TimeZone).ToList();

        return new AgentZone(zones.FirstOrDefault() ?? host.Id, zones.Distinct().Count() > 1);
    }
}
