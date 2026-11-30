using System.Text.Json;
using System.Text.Json.Nodes;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Vaults;
using PowerLoom.Features.Tasks.Schedules;
using PowerLoom.Features.Tasks.Schedules.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Tasks;

// A task schedule has no time zone of its own (user decision 2026-12-01): its cron is read in the Work hours zone of its vault, this PC's
// while the vault chose none (the test host's PC is UTC), a zone sent with it is ignored, and a save may not make it tick more often than
// a flow's Schedule trigger may.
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
    private static readonly DateTimeOffset NineInKyiv = new(2026, 11, 2, 7, 0, 0, TimeSpan.Zero);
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

        await TestVaultZone.ResetAsync(host);
        await db.TaskSchedules.Where(schedule => schedule.Name.StartsWith(Prefix)).ExecuteDeleteAsync();
    }

    [Fact]
    public async Task A_schedule_ticks_at_its_cron_on_the_wall_clock_of_its_vault_s_zone()
    {
        await TestVaultZone.SetAsync(host, Tokyo);

        var saved = await SaveAsync(Input("tick-tokyo", NineInTheMorning));
        var entry = await EntryOfAsync(saved.Id);

        Assert.Equal(Tokyo, entry.TimeZone);
        Assert.True(CronDue.IsDue(entry.Cron, NineInTokyo, entry.TimeZone));
        Assert.False(CronDue.IsDue(entry.Cron, NineInUtc, entry.TimeZone));
    }

    [Fact]
    public async Task A_vault_that_chose_no_zone_reads_its_schedules_in_the_PC_s_zone()
    {
        var saved = await SaveAsync(Input("tick-pc", NineInTheMorning));
        var entry = await EntryOfAsync(saved.Id);

        Assert.Equal("UTC", entry.TimeZone);
        Assert.True(CronDue.IsDue(entry.Cron, NineInUtc, entry.TimeZone));
    }

    [Fact]
    public async Task A_schedule_follows_a_change_of_its_vault_s_zone_without_being_saved_again()
    {
        await TestVaultZone.SetAsync(host, Tokyo);

        var saved = await SaveAsync(Input("follows", NineInTheMorning));

        await TestVaultZone.SetAsync(host, Kyiv);

        var entry = await EntryOfAsync(saved.Id);

        Assert.Equal(Kyiv, entry.TimeZone);
        Assert.True(CronDue.IsDue(entry.Cron, NineInKyiv, entry.TimeZone));
        Assert.False(CronDue.IsDue(entry.Cron, NineInTokyo, entry.TimeZone));
    }

    [Fact]
    public async Task A_zone_sent_with_a_schedule_is_ignored_and_the_answer_has_none()
    {
        await TestVaultZone.SetAsync(host, Kyiv);

        var body = JsonSerializer.SerializeToNode(Input("old-client", NineInTheMorning), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

        body["timeZone"] = "Mars/Base";

        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(body).ToUrl("/api/task-schedules");
            scenario.StatusCodeShouldBeOk();
        });
        var saved = JsonNode.Parse(await result.ReadAsTextAsync())!;
        var entry = await EntryOfAsync(saved["id"]!.GetValue<int>());

        Assert.Null(saved["timeZone"]);
        Assert.Equal(Kyiv, entry.TimeZone);
    }

    [Theory]
    [InlineData("*/5 * * * *")]
    [InlineData("0,10 * * * *")]
    [InlineData("* * * * *")]
    public async Task A_schedule_that_ticks_more_often_than_every_15_minutes_is_refused(string cron)
    {
        var refused = await RefusedAsync(Input("too-often", cron));

        Assert.Contains("runs more often than every 15 minutes", refused);
    }

    [Theory]
    [InlineData("*/15 * * * *")]
    [InlineData("0 */6 * * *")]
    [InlineData("0 7 * * 1")]
    public async Task A_schedule_every_15_minutes_or_slower_is_kept(string cron)
    {
        var saved = await SaveAsync(Input("slow-enough", cron));

        Assert.Equal(cron, saved.Cron);
    }

    [Fact]
    public async Task A_schedule_saved_before_the_limit_keeps_ticking_and_can_be_switched_off_or_saved_as_it_is()
    {
        var id = await SeedSavedBeforeTheLimitAsync("frequent", "*/5 * * * *");
        var tenPastFive = new DateTimeOffset(2026, 11, 2, 10, 5, 0, TimeSpan.Zero);
        var entry = await EntryOfAsync(id);

        var asItIs = await SaveAsync(Input("frequent", "*/5 * * * *", id));
        var off = await SaveAsync(Input("frequent", "*/5 * * * *", id, enabled: false));

        Assert.True(CronDue.IsDue(entry.Cron, tenPastFive, entry.TimeZone));
        Assert.Equal(("*/5 * * * *", "*/5 * * * *"), (asItIs.Cron, off.Cron));
        Assert.False((await LoadAsync(id)).Enabled);
    }

    [Fact]
    public async Task A_schedule_saved_before_the_limit_is_refused_when_its_cron_changes_or_it_is_switched_back_on()
    {
        var on = await SeedSavedBeforeTheLimitAsync("frequent-on", "*/5 * * * *");
        var off = await SeedSavedBeforeTheLimitAsync("frequent-off", "*/5 * * * *", enabled: false);

        var faster = await RefusedAsync(Input("frequent-on", "*/10 * * * *", on));
        var switchedOn = await RefusedAsync(Input("frequent-off", "*/5 * * * *", off));
        var slowerSwitchedOn = await SaveAsync(Input("frequent-off", "*/15 * * * *", off));

        Assert.All(new[] { faster, switchedOn }, refused => Assert.Contains("runs more often than every 15 minutes", refused));
        Assert.Equal("*/15 * * * *", slowerSwitchedOn.Cron);
    }

    private static ScheduleInput Input(string name, string cron, int? id = null, bool enabled = true)
    {
        return new ScheduleInput(id, $"{Prefix}{name}", PowerLoomHost.Vault, cron, enabled, "research", "Check the retries", null, [RepoName]);
    }

    private async Task<SavedSchedule> SaveAsync(ScheduleInput input)
    {
        var saved = await host.Host.PutJson(input, "/api/task-schedules").Receive<SavedSchedule>();

        return saved!;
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

    private async Task<int> SeedSavedBeforeTheLimitAsync(string name, string cron, bool enabled = true)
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

    private async Task<CronEntry> EntryOfAsync(int id)
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<TaskScheduleCronSource>().Single();

        return (await source.EntriesAsync(CancellationToken.None)).Single(entry => entry.Key == $"task-schedule:{id}");
    }
}
