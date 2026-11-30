using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Vaults.Add.Models;
using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Features.Vaults.WorkHours.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Cleanup;

// The daily cleanup of a vault is at 21:00 in the zone of its Work hours (UTC without one) and is caught up once when PowerLoom was off.
[Collection(PowerLoomCollection.Name)]
public sealed class CleanupScheduleTests(PowerLoomHost host)
{
    [Fact]
    public async Task A_vault_with_a_zone_cleans_up_at_21_00_there()
    {
        const string vault = "cleanup-zone-bangkok";

        await AddVaultAsync(vault, "Asia/Bangkok");

        var entry = await CleanupOfAsync(vault);

        Assert.Equal(CleanupCronSource.Cron, entry.Cron);
        Assert.True(CronDue.IsDue(entry.Cron, new DateTimeOffset(2026, 12, 1, 14, 0, 0, TimeSpan.Zero), entry.TimeZone));
        Assert.False(CronDue.IsDue(entry.Cron, new DateTimeOffset(2026, 12, 1, 21, 0, 0, TimeSpan.Zero), entry.TimeZone));
    }

    [Fact]
    public async Task A_vault_without_a_zone_cleans_up_at_21_00_utc()
    {
        const string vault = "cleanup-zone-none";

        await AddVaultAsync(vault, null);

        var entry = await CleanupOfAsync(vault);

        Assert.Null(entry.TimeZone);
        Assert.True(CronDue.IsDue(entry.Cron, new DateTimeOffset(2026, 12, 1, 21, 0, 0, TimeSpan.Zero), entry.TimeZone));
    }

    [Fact]
    public async Task A_zone_that_cannot_be_read_falls_back_to_utc()
    {
        const string vault = "cleanup-zone-broken";

        await AddVaultAsync(vault, "Nowhere/Land");

        Assert.Null((await CleanupOfAsync(vault)).TimeZone);
    }

    [Fact]
    public async Task A_cleanup_missed_while_the_app_was_off_runs_once_when_it_is_back()
    {
        const string vault = "cleanup-zone-catch-up";

        await AddVaultAsync(vault, "Asia/Bangkok");

        var entry = await CleanupOfAsync(vault);
        var back = new DateTimeOffset(2026, 12, 2, 1, 0, 0, TimeSpan.Zero);
        var yesterdaysRun = new DateTimeOffset(2026, 11, 30, 14, 0, 0, TimeSpan.Zero);

        var catchUp = CronCatchUp.OccurrenceToRun(entry, new Dictionary<string, DateTimeOffset> { [entry.Key] = yesterdaysRun }, back);
        var again = CronCatchUp.OccurrenceToRun(entry, new Dictionary<string, DateTimeOffset> { [entry.Key] = catchUp!.Value }, back.AddMinutes(1));

        Assert.Equal(new DateTimeOffset(2026, 12, 1, 14, 0, 0, TimeSpan.Zero), catchUp);
        Assert.Null(again);
    }

    private async Task AddVaultAsync(string vault, string? timeZone)
    {
        await host.Host.PostJson(new AddVaultRequest(vault), "/api/vaults").Receive<AddedVault>();

        if (timeZone is null)
        {
            return;
        }

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await VaultSettings.SaveAsync(db, vault, WorkHoursSettingsStore.SettingsKey, new WorkHoursSettings { TimeZone = timeZone }, CancellationToken.None);
    }

    private async Task<CronEntry> CleanupOfAsync(string vault)
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<CleanupCronSource>().Single();

        return (await source.EntriesAsync(CancellationToken.None)).Single(entry => entry.Key == $"cleanup:{vault}");
    }
}
