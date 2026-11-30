using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Features.Vaults.WorkHours.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Vaults;

// The zone a vault's schedules run in: the one chosen in its Work hours, the PC's while it chose none (user decision 2026-12-01). The test
// host's own PC is UTC, so these read with a PC in Asia/Bangkok.
[Collection(PowerLoomCollection.Name)]
public sealed class VaultZonesTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Bangkok = "Asia/Bangkok";
    private const string Kyiv = "Europe/Kyiv";
    private const string Untouched = "zones-untouched";
    private const string ShippedHours = "zones-shipped";
    private const string KyivHours = "zones-kyiv";
    private const string UtcWithOwnHours = "zones-utc-own";
    private const string SavedUtc = "zones-saved-utc";
    private const string Vault = "test-vault";

    private static readonly HostTimeZone BangkokPc = new(Bangkok);

    public async Task InitializeAsync() => await RemoveSeededRowsAsync();

    public async Task DisposeAsync() => await RemoveSeededRowsAsync();

    [Fact]
    public async Task A_vault_follows_the_PC_s_zone_unless_it_chose_one()
    {
        await SeedVaultAsync(Untouched, null);
        await SeedVaultAsync(ShippedHours, new WorkHoursSettings());
        await SeedVaultAsync(KyivHours, new WorkHoursSettings { TimeZone = Kyiv });
        await SeedVaultAsync(UtcWithOwnHours, new WorkHoursSettings { TimeZone = "UTC", Start = "08:00" });

        var zones = await ZonesAsync();

        Assert.Equal(Bangkok, zones[Untouched]);
        Assert.Equal(Bangkok, zones[ShippedHours]);
        Assert.Equal(Kyiv, zones[KyivHours]);
        Assert.Equal("UTC", zones[UtcWithOwnHours]);
    }

    [Fact]
    public async Task The_Work_hours_a_vault_reads_back_are_the_shipped_ones_in_the_PC_s_zone_until_it_chooses()
    {
        await SeedVaultAsync(ShippedHours, new WorkHoursSettings());
        await SeedVaultAsync(KyivHours, new WorkHoursSettings { TimeZone = Kyiv, End = "16:00" });

        var shipped = await ReadHoursAsync(ShippedHours);
        var chosen = await ReadHoursAsync(KyivHours);
        var untouched = await ReadHoursAsync(Untouched);

        Assert.Equal((Bangkok, "09:00", "17:00"), (shipped.TimeZone, shipped.Start, shipped.End));
        Assert.Equal((Kyiv, "09:00", "16:00"), (chosen.TimeZone, chosen.Start, chosen.End));
        Assert.Equal((Bangkok, "09:00", "17:00"), (untouched.TimeZone, untouched.Start, untouched.End));
    }

    [Fact]
    public async Task UTC_with_the_shipped_values_saved_through_the_store_is_kept_after_a_reload_while_the_unflagged_ones_follow_the_PC()
    {
        await SeedVaultAsync(ShippedHours, new WorkHoursSettings());
        await SeedVaultAsync(SavedUtc, null);
        await SaveThroughStoreAsync(SavedUtc, new WorkHoursSettings { TimeZone = "UTC" });

        var zones = await ZonesAsync();
        var reloaded = await ReadHoursAsync(SavedUtc);

        Assert.Equal("UTC", zones[SavedUtc]);
        Assert.Equal(Bangkok, zones[ShippedHours]);
        Assert.Equal(("UTC", true), (reloaded.TimeZone, reloaded.Chosen));
    }

    [Fact]
    public async Task The_test_host_s_PC_is_UTC_so_a_vault_that_chose_nothing_is_read_in_UTC()
    {
        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<WorkHoursSettingsStore>();

        Assert.Equal("UTC", (await store.ReadAsync(Vault, CancellationToken.None)).TimeZone);
    }

    private async Task<Dictionary<string, string>> ZonesAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return (await VaultZones.ReadAsync(db, BangkokPc, CancellationToken.None)).ToDictionary(zone => zone.Vault, zone => zone.TimeZone);
    }

    private async Task SaveThroughStoreAsync(string vault, WorkHoursSettings settings)
    {
        using var scope = host.Host.Services.CreateScope();
        var store = new WorkHoursSettingsStore(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), BangkokPc);

        Assert.True((await store.SaveAsync(vault, settings, CancellationToken.None)).Ok);
    }

    private async Task<WorkHoursSettings> ReadHoursAsync(string vault)
    {
        using var scope = host.Host.Services.CreateScope();

        return await new WorkHoursSettingsStore(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), BangkokPc).ReadAsync(vault, CancellationToken.None);
    }

    private async Task SeedVaultAsync(string vault, WorkHoursSettings? saved)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"INSERT INTO vault (name, features) VALUES ({vault}, '{{}}'::jsonb) ON CONFLICT DO NOTHING");

        if (saved is not null)
            await VaultSettings.SaveAsync(db, vault, WorkHoursSettingsStore.SettingsKey, saved, CancellationToken.None);
    }

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        foreach (var vault in new[] { Untouched, ShippedHours, KyivHours, UtcWithOwnHours, SavedUtc })
        {
            await VaultSettings.DeleteAsync(db, vault, WorkHoursSettingsStore.SettingsKey, CancellationToken.None);
            await db.Database.ExecuteSqlAsync($"DELETE FROM vault WHERE name = {vault}");
        }
    }
}
