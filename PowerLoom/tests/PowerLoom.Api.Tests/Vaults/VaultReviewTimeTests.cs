using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Tasks.Schedules;
using PowerLoom.Features.Vaults.Add;
using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Vaults;

// The vault review follows the user's own time (user decision 2026-11-30, as the cleanup's 21:00): each vault's schedule makes its task at
// 21:00 in the vault's Work hours zone and the Vault review agent takes the tasks up at 21:15 in the vaults' zone, once, also after the PC
// was off in the evening. A vault that chose no zone has the PC's (user decision 2026-12-01; the test host's PC is UTC). Asia/Bangkok is
// UTC+7: 21:00 there is 14:00 UTC.
[Collection(PowerLoomCollection.Name)]
public sealed class VaultReviewTimeTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Bangkok = "Asia/Bangkok";
    private const string Kyiv = "Europe/Kyiv";
    // Digits first, so these sort ahead of any vault another test left: the agent takes the first vault's zone.
    private const string ZonedVault = "00-review-time-bangkok";
    private const string PlainVault = "00-review-time-plain";
    private const string Agent = "vault-review";

    private static readonly DateTimeOffset NineInTheEvening = new(2026, 12, 1, 14, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset QuarterPastNine = new(2026, 12, 1, 14, 15, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset NextMorning = new(2026, 12, 2, 2, 40, 0, TimeSpan.Zero);

    public async Task InitializeAsync() => await RemoveSeededRowsAsync();

    public async Task DisposeAsync() => await RemoveSeededRowsAsync();

    [Fact]
    public async Task A_new_vault_s_review_schedule_is_21_00_in_its_Work_hours_zone()
    {
        await SeedVaultAsync(ZonedVault, Bangkok);

        var schedule = await EnsureScheduleAsync(ZonedVault);
        var entry = await ScheduleEntryAsync(schedule);

        Assert.Equal("0 21 * * *", schedule.Cron);
        Assert.Equal(Bangkok, entry.TimeZone);
        Assert.True(CronDue.IsDue(entry.Cron, NineInTheEvening, entry.TimeZone));
        Assert.False(CronDue.IsDue(entry.Cron, NineInTheEvening.AddHours(-7), entry.TimeZone));
    }

    [Fact]
    public async Task A_review_schedule_follows_a_later_change_of_the_Work_hours_zone()
    {
        await SeedVaultAsync(ZonedVault, Bangkok);

        var schedule = await EnsureScheduleAsync(ZonedVault);

        await SeedVaultAsync(ZonedVault, Kyiv);

        var entry = await ScheduleEntryAsync(schedule);

        Assert.Equal(Kyiv, entry.TimeZone);
        Assert.False(CronDue.IsDue(entry.Cron, NineInTheEvening, entry.TimeZone));
    }

    [Fact]
    public async Task A_new_vault_without_a_zone_gets_21_00_in_the_PC_s_zone()
    {
        await SeedVaultAsync(PlainVault, null);

        var schedule = await EnsureScheduleAsync(PlainVault);
        var entry = await ScheduleEntryAsync(schedule);

        Assert.Equal("0 21 * * *", schedule.Cron);
        Assert.Equal("UTC", entry.TimeZone);
    }

    [Fact]
    public void A_vault_missing_from_the_zones_is_read_in_the_PC_s_zone()
    {
        var zones = new[] { new VaultZone("a", Kyiv) };

        Assert.Equal((Kyiv, Bangkok), (VaultZones.ZoneOf(zones, "a", new HostTimeZone(Bangkok)), VaultZones.ZoneOf(zones, "b", new HostTimeZone(Bangkok))));
    }

    [Theory]
    [InlineData(Bangkok, Bangkok, Bangkok)]
    [InlineData(Bangkok, Kyiv, Bangkok)]
    [InlineData(Kyiv, Bangkok, Kyiv)]
    public void The_agents_take_the_zone_the_vaults_share_or_the_first_vault_s_when_they_differ(string first, string second, string expected)
    {
        var zone = VaultZones.AgentZoneOf([new VaultZone("a", first), new VaultZone("b", second)], new HostTimeZone("Asia/Tokyo"));

        Assert.Equal(expected, zone);
    }

    [Fact]
    public void The_agents_take_the_PC_s_zone_while_there_is_no_vault()
    {
        Assert.Equal(Bangkok, VaultZones.AgentZoneOf([], new HostTimeZone(Bangkok)));
    }

    [Fact]
    public async Task The_agent_s_pick_up_is_21_15_in_the_vaults_zone()
    {
        await SeedVaultAsync(ZonedVault, Bangkok);
        await StoreAgentAsync("15 21 * * *");

        var entry = await EntryAsync();

        Assert.Equal(("15 21 * * *", Bangkok), (entry.Cron, entry.TimeZone));
        Assert.True(CronDue.IsDue(entry.Cron, QuarterPastNine, entry.TimeZone));
        Assert.False(CronDue.IsDue(entry.Cron, NineInTheEvening, entry.TimeZone));
    }

    [Fact]
    public async Task The_agent_s_pick_up_is_in_the_PC_s_zone_while_the_first_vault_chose_none()
    {
        await SeedVaultAsync(PlainVault, null);
        await StoreAgentAsync("15 21 * * *");

        var source = new AgentCronSource(host.Host.Services.GetRequiredService<IServiceScopeFactory>(), host.Host.Services.GetRequiredService<TimeProvider>(), new HostTimeZone(Bangkok));
        var entry = (await source.EntriesAsync(CancellationToken.None)).Single(row => row.Key == $"agent:{Agent}");

        Assert.Equal(Bangkok, entry.TimeZone);
        Assert.True(CronDue.IsDue(entry.Cron, QuarterPastNine, entry.TimeZone));
    }

    [Fact]
    public async Task A_zone_an_older_agent_definition_still_holds_is_ignored_and_every_agent_is_read_in_the_vaults_zone()
    {
        await SeedVaultAsync(ZonedVault, Bangkok);
        await StoreAgentAsync("15 21 * * *");
        await StoreStaleAgentZoneAsync(Kyiv);

        var source = host.Host.Services.GetServices<ICronSource>().OfType<AgentCronSource>().Single();
        var entries = await source.EntriesAsync(CancellationToken.None);

        Assert.Equal(Bangkok, (await EntryAsync()).TimeZone);
        Assert.All(entries, entry => Assert.Equal(Bangkok, entry.TimeZone));
    }

    [Fact]
    public async Task A_pick_up_missed_while_PowerLoom_was_off_in_the_evening_runs_once_when_it_is_back_and_not_again()
    {
        await SeedVaultAsync(ZonedVault, Bangkok);
        await StoreAgentAsync("15 21 * * *");

        var entry = await EntryAsync();
        var yesterday = new Dictionary<string, DateTimeOffset> { [entry.Key] = QuarterPastNine.AddDays(-1) };
        var today = new Dictionary<string, DateTimeOffset> { [entry.Key] = QuarterPastNine };

        Assert.NotNull(entry.CatchUpFrom);
        Assert.Equal(QuarterPastNine, CronCatchUp.OccurrenceToRun(entry, yesterday, NextMorning));
        Assert.Null(CronCatchUp.OccurrenceToRun(entry, today, NextMorning));
    }

    private async Task<CronEntry> ScheduleEntryAsync(TaskSchedule schedule)
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<TaskScheduleCronSource>().Single();

        return (await source.EntriesAsync(CancellationToken.None)).Single(entry => entry.Key == $"task-schedule:{schedule.Id}");
    }

    private async Task<CronEntry> EntryAsync()
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<AgentCronSource>().Single();

        return (await source.EntriesAsync(CancellationToken.None)).Single(entry => entry.Key == $"agent:{Agent}");
    }

    private async Task<TaskSchedule> EnsureScheduleAsync(string vault)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<VaultReviewSchedule>().EnsureAsync(vault, CancellationToken.None);

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().TaskSchedules.AsNoTracking().SingleAsync(schedule => schedule.Vault == vault && schedule.TaskType == "vault-review");
    }

    private async Task SeedVaultAsync(string vault, string? zone)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var key = WorkHoursKey(vault);
        var value = zone is null ? "{}" : $$"""{"timeZone":"{{zone}}"}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO vault (name, features) VALUES ({vault}, '{{}}'::jsonb) ON CONFLICT DO NOTHING");
        await db.Database.ExecuteSqlAsync($"INSERT INTO config (key, value) VALUES ({key}, {value}::jsonb) ON CONFLICT (key) DO UPDATE SET value = excluded.value");
    }

    // The test host's other vault saved no zone, so the agent's zone is the one of the seeded vault.
    private async Task StoreAgentAsync(string cron)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"UPDATE agent_config.agent SET definition = jsonb_set(jsonb_set(definition, '{{enabled}}', 'true'::jsonb), '{{schedule}}', to_jsonb({cron}::text)) WHERE id = {Agent}");
    }

    private async Task StoreStaleAgentZoneAsync(string zone)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"UPDATE agent_config.agent SET definition = jsonb_set(definition, '{{scheduleTimeZone}}', to_jsonb({zone}::text)) WHERE id = {Agent}");
    }

    private static string WorkHoursKey(string vault) => $"vault:{vault}:workHours";

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"DELETE FROM task_schedule WHERE vault IN ({ZonedVault}, {PlainVault})");
        await db.Database.ExecuteSqlAsync($"DELETE FROM config WHERE key IN ({WorkHoursKey(ZonedVault)}, {WorkHoursKey(PlainVault)})");
        await db.Database.ExecuteSqlAsync($"DELETE FROM vault WHERE name IN ({ZonedVault}, {PlainVault})");
        await db.Database.ExecuteSqlAsync($"UPDATE agent_config.agent SET definition = (definition - 'scheduleTimeZone' - 'schedule') WHERE id = {Agent}");
    }
}
