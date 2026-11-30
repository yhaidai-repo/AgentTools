using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Tasks.CreateTask;
using PowerLoom.Features.Tasks.Schedules;
using PowerLoom.Features.Tasks.Schedules.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using Wolverine;

namespace PowerLoom.Api.Tests.Tasks;

// A task schedule's cron is read in the time zone saved with it (UTC for one saved before zones), and a save may not make it tick
// more often than a flow's Schedule trigger may.
[Collection(PowerLoomCollection.Name)]
public sealed class TaskScheduleZoneTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string RepoId = "r-zone-schedule";
    private const string RepoName = "ZoneScheduleRepo";
    private const string Prefix = "Zone schedule ";
    private const string Tokyo = "Asia/Tokyo";
    private const string Kyiv = "Europe/Kyiv";
    private const string NineInTheMorning = "0 9 * * *";

    private static readonly DateTimeOffset NineInTokyo = new(2026, 11, 2, 0, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset NineInUtc = new(2026, 11, 2, 9, 0, 0, TimeSpan.Zero);

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (await db.Repos.AnyAsync(repo => repo.Id == RepoId))
            return;

        db.Repos.Add(new Repo { Id = RepoId, AdoProject = "Proj", Name = RepoName, RemoteUrl = "https://x", Vault = PowerLoomHost.Vault });
        await db.SaveChangesAsync();
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.TaskSchedules.Where(schedule => schedule.Name.StartsWith(Prefix)).ExecuteDeleteAsync();
    }

    [Fact]
    public async Task A_schedule_keeps_the_time_zone_it_was_saved_with_a_save_without_one_leaves_it_and_a_new_one_without_is_read_in_the_PC_s_zone()
    {
        var created = await SaveAsync(Input("keeps", NineInTheMorning, $" {Tokyo} "));
        var kept = await SaveAsync(Input("keeps", NineInTheMorning, null, created.Id));
        var changed = await SaveAsync(Input("keeps", NineInTheMorning, Kyiv, created.Id));
        var unzoned = await SaveAsync(Input("unzoned", NineInTheMorning, null));

        Assert.Equal((Tokyo, Tokyo, Kyiv), (created.TimeZone, kept.TimeZone, changed.TimeZone));
        Assert.Equal(Kyiv, (await LoadAsync(created.Id)).TimeZone);
        Assert.Equal("UTC", unzoned.TimeZone);
        Assert.Equal("UTC", (await LoadAsync(unzoned.Id)).TimeZone);
    }

    [Fact]
    public async Task On_a_PC_in_Bangkok_a_new_schedule_without_a_zone_is_read_there_and_an_old_one_without_keeps_being_read_in_UTC()
    {
        var old = await SeedSavedBeforeZonesAsync("pc-old", NineInTheMorning);

        var created = await SaveOnBangkokPcAsync(Input("pc-new", NineInTheMorning, null));
        var oldSaved = await SaveOnBangkokPcAsync(Input("pc-old", NineInTheMorning, null, old));
        var chosen = await SaveOnBangkokPcAsync(Input("pc-chosen", NineInTheMorning, Kyiv));

        Assert.Equal(("Asia/Bangkok", null, Kyiv), (created.TimeZone, oldSaved.TimeZone, chosen.TimeZone));
    }

    [Fact]
    public async Task A_time_zone_the_server_does_not_know_is_refused()
    {
        var refused = await RefusedAsync(Input("mars", NineInTheMorning, "Mars/Base"));

        Assert.Contains("Mars/Base", refused);
        Assert.Contains("isn't a time zone", refused);
    }

    [Fact]
    public async Task A_schedule_ticks_at_its_cron_on_the_wall_clock_of_its_zone_and_one_without_a_zone_in_UTC()
    {
        var tokyo = await SaveAsync(Input("tick-tokyo", NineInTheMorning, Tokyo));
        var old = await SeedSavedBeforeZonesAsync("tick-old", NineInTheMorning);
        var entries = await CronEntriesAsync();
        var inTokyo = entries.Single(entry => entry.Key == $"task-schedule:{tokyo.Id}");
        var inUtc = entries.Single(entry => entry.Key == $"task-schedule:{old}");

        Assert.Equal((Tokyo, null), (inTokyo.TimeZone, inUtc.TimeZone));
        Assert.True(CronDue.IsDue(inTokyo.Cron, NineInTokyo, inTokyo.TimeZone));
        Assert.False(CronDue.IsDue(inTokyo.Cron, NineInUtc, inTokyo.TimeZone));
        Assert.True(CronDue.IsDue(inUtc.Cron, NineInUtc, inUtc.TimeZone));
        Assert.False(CronDue.IsDue(inUtc.Cron, NineInTokyo, inUtc.TimeZone));
    }

    [Theory]
    [InlineData("*/5 * * * *")]
    [InlineData("0,10 * * * *")]
    [InlineData("* * * * *")]
    public async Task A_schedule_that_ticks_more_often_than_every_15_minutes_is_refused(string cron)
    {
        var refused = await RefusedAsync(Input("too-often", cron, Kyiv));

        Assert.Contains("runs more often than every 15 minutes", refused);
    }

    [Theory]
    [InlineData("*/15 * * * *")]
    [InlineData("0 */6 * * *")]
    [InlineData("0 7 * * 1")]
    public async Task A_schedule_every_15_minutes_or_slower_is_kept(string cron)
    {
        var saved = await SaveAsync(Input("slow-enough", cron, Kyiv));

        Assert.Equal(cron, saved.Cron);
    }

    [Fact]
    public async Task A_schedule_saved_before_the_limit_keeps_ticking_and_can_be_switched_off_or_saved_as_it_is()
    {
        var id = await SeedSavedBeforeZonesAsync("frequent", "*/5 * * * *");
        var tenPastFive = new DateTimeOffset(2026, 11, 2, 10, 5, 0, TimeSpan.Zero);
        var entry = (await CronEntriesAsync()).Single(row => row.Key == $"task-schedule:{id}");

        var asItIs = await SaveAsync(Input("frequent", "*/5 * * * *", null, id));
        var inUtc = await SaveAsync(Input("frequent", "*/5 * * * *", "UTC", id));
        var off = await SaveAsync(Input("frequent", "*/5 * * * *", null, id, enabled: false));

        Assert.True(CronDue.IsDue(entry.Cron, tenPastFive, entry.TimeZone));
        Assert.Equal(("*/5 * * * *", "*/5 * * * *", "*/5 * * * *"), (asItIs.Cron, inUtc.Cron, off.Cron));
        Assert.False((await LoadAsync(id)).Enabled);
    }

    [Fact]
    public async Task A_schedule_saved_before_the_limit_is_refused_when_its_cron_or_zone_changes_or_it_is_switched_back_on()
    {
        var on = await SeedSavedBeforeZonesAsync("frequent-on", "*/5 * * * *");
        var off = await SeedSavedBeforeZonesAsync("frequent-off", "*/5 * * * *", enabled: false);

        var faster = await RefusedAsync(Input("frequent-on", "*/10 * * * *", null, on));
        var elsewhere = await RefusedAsync(Input("frequent-on", "*/5 * * * *", Kyiv, on));
        var switchedOn = await RefusedAsync(Input("frequent-off", "*/5 * * * *", null, off));
        var slowerSwitchedOn = await SaveAsync(Input("frequent-off", "*/15 * * * *", null, off));

        Assert.All(new[] { faster, elsewhere, switchedOn }, refused => Assert.Contains("runs more often than every 15 minutes", refused));
        Assert.Equal("*/15 * * * *", slowerSwitchedOn.Cron);
    }

    private static ScheduleInput Input(string name, string cron, string? timeZone, int? id = null, bool enabled = true)
    {
        return new ScheduleInput(id, $"{Prefix}{name}", PowerLoomHost.Vault, cron, enabled, "research", "Check the retries", null, [RepoName], timeZone);
    }

    private async Task<SavedSchedule> SaveAsync(ScheduleInput input)
    {
        var saved = await host.Host.PutJson(input, "/api/task-schedules").Receive<SavedSchedule>();

        return saved!;
    }

    private async Task<TaskSchedule> SaveOnBangkokPcAsync(ScheduleInput input)
    {
        using var scope = host.Host.Services.CreateScope();
        var services = scope.ServiceProvider;
        var scheduling = new TaskScheduling(services.GetRequiredService<PowerLoomDbContext>(), services.GetRequiredService<TaskCreation>(), services.GetRequiredService<IMessageBus>(), new HostTimeZone("Asia/Bangkok"));
        var saved = await scheduling.SaveAsync(input, CancellationToken.None);

        return saved.Value!;
    }

    private async Task<string> RefusedAsync(ScheduleInput input)
    {
        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(input).ToUrl("/api/task-schedules");
            scenario.StatusCodeShouldBe(400);
        });

        return await refused.ReadAsTextAsync();
    }

    private async Task<int> SeedSavedBeforeZonesAsync(string name, string cron, bool enabled = true)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var row = db.TaskSchedules.Add(new TaskSchedule { Name = $"{Prefix}{name}", AgentId = "*", TaskType = "research", Vault = PowerLoomHost.Vault, Cron = cron, Enabled = enabled, Params = """{"description": "Check the retries"}""" }).Entity;

        await db.SaveChangesAsync();

        return row.Id;
    }

    private async Task<TaskSchedule> LoadAsync(int id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().TaskSchedules.AsNoTracking().SingleAsync(row => row.Id == id);
    }

    private async Task<IReadOnlyList<CronEntry>> CronEntriesAsync()
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<TaskScheduleCronSource>().Single();

        return await source.EntriesAsync(CancellationToken.None);
    }
}
