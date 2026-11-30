using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Vaults.Add.Models;
using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Vaults.Add;

// When the vault review happens (user decision 2026-11-30: times are the user's own, not UTC, as the cleanup's 21:00): each vault's
// schedule creates its task at 21:00 in the vault's Work hours time zone, and the Vault review agent picks the tasks up at 21:15 in the
// zone of the vaults, so every vault's task starts that evening. A schedule has its zone saved with it; the agent is one for all vaults,
// so it takes the zone the vaults share, or the first vault's when they differ (the agent's Config says so). UTC when none is saved.
public static class VaultReviewTime
{
    public const string TaskCron = "0 21 * * *";
    public const string PickUpCron = "15 21 * * *";
    public const string AgentId = "vault-review";

    /// <summary>The zone a vault's review schedule is read in: its Work hours zone, null (UTC) when it has none or one PowerLoom can't read.</summary>
    public static async Task<string?> ZoneOfVaultAsync(PowerLoomDbContext db, string vault, CancellationToken cancellation)
    {
        var zones = await VaultZones.ReadAsync(db, cancellation);

        return ReadableZone(zones.FirstOrDefault(zone => zone.Vault == vault)?.TimeZone);
    }

    /// <summary>The zone of the agent's daily pick-up and whether the vaults with a zone disagree on it.</summary>
    public static async Task<AgentZone> AgentZoneAsync(PowerLoomDbContext db, CancellationToken cancellation)
    {
        return AgentZoneOf(await VaultZones.ReadAsync(db, cancellation));
    }

    public static AgentZone AgentZoneOf(IReadOnlyList<VaultZone> vaults)
    {
        var zones = vaults.Select(vault => ReadableZone(vault.TimeZone)).OfType<string>().ToList();

        return new AgentZone(zones.FirstOrDefault(), zones.Distinct().Count() > 1);
    }

    private static string? ReadableZone(string? zone) => !string.IsNullOrWhiteSpace(zone) && CronDue.IsValid(TaskCron, zone) ? zone : null;
}
