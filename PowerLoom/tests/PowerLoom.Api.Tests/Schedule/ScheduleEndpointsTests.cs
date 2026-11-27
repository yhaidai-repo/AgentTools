using System.Net;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;
using static PowerLoom.Api.Tests.Schedule.ForecastData;

namespace PowerLoom.Api.Tests.Schedule;

[Collection(PowerLoomCollection.Name)]
public sealed class ScheduleEndpointsTests(PowerLoomHost host) : IAsyncLifetime
{
    // A vault of its own: other tests' estimates must not show up in its forecast.
    private const string Vault = "schedule-vault";
    private const string Sprint = "proj\\Sprint 7";
    private const string Path = $"/api/vaults/{Vault}/schedule";
    private const string ForecastPath = $"{Path}/forecast";
    private const int OpenPbi = 910001;
    private const int ClosedPbi = 910002;
    private const int ReplacedEstimatePbi = 910003;
    private const string Task = "AT-910001";
    private const string Stages = """[{"stage":"planning","agentHours":1,"userHours":0},{"stage":"implement","agentHours":2,"userHours":1}]""";

    private static readonly int[] Pbis = [OpenPbi, ClosedPbi, ReplacedEstimatePbi];
    private static readonly ForecastRequest Request = new([], new CalibrationRatio(null, null, false), null);

    private TestClock Clock => host.Host.Services.GetRequiredService<TestClock>();

    private FakeRunnerClient Runner => host.Host.Services.GetRequiredService<FakeRunnerClient>();

    public async System.Threading.Tasks.Task InitializeAsync()
    {
        await ForgetAsync();
        await SeedAsync();
        Clock.HeldAt = new DateTimeOffset(FridayMorning);
    }

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        Clock.HeldAt = null;
        Runner.Health = FakeRunnerClient.Unreachable;
        await ForgetAsync();
    }

    [Fact]
    public async System.Threading.Tasks.Task A_forecast_plans_the_open_work_and_writes_nothing()
    {
        var forecast = await ForecastAsync(Request);
        var saved = await host.Host.GetAsJson<SavedWorkSchedule>(Path);

        // The PBI in the current sprint goes first; its planning task is done, so only implement is left.
        Assert.Equal(
            [((int?)OpenPbi, null, "implement", "agent"), (null, Task, "planning", "agent"), (OpenPbi, null, "implement", "user"), (null, Task, "implement", "agent"), (null, Task, "implement", "user")],
            forecast.Slots.Select(slot => (slot.PbiId, slot.TaskId, slot.Stage, slot.Kind)));
        Assert.Equal((false, 5, 2), (forecast.Saved, forecast.Diff.AddedSlots.Count, forecast.Diff.ChangedItems.Count));
        Assert.Equal((Utc(27, 8), Utc(27, 10)), (forecast.Slots[0].StartsAt, forecast.Slots[0].EndsAt));
        Assert.Equal([((int?)OpenPbi, true), (null, false)], forecast.Items.OrderByDescending(item => item.PbiId).Select(item => (item.PbiId, item.Late)));
        Assert.Equal((null, 0), (saved!.SavedAt, saved.Slots.Count));
        Assert.Equal(0, await SaveCountAsync());
    }

    [Fact]
    public async System.Threading.Tasks.Task A_saved_forecast_is_read_back_and_saving_it_unchanged_writes_nothing()
    {
        var first = await SaveAsync(null);

        Clock.HeldAt = new DateTimeOffset(FridayMorning.AddSeconds(-30));
        var second = await SaveAsync(null);
        var saved = await host.Host.GetAsJson<SavedWorkSchedule>(Path);

        Assert.Equal((true, false), (first.Saved, second.Saved));
        Assert.Empty(second.Diff.AddedSlots);
        Assert.Empty(second.Diff.RemovedSlots);
        Assert.Empty(second.Diff.ChangedItems);
        Assert.Equal(FridayMorning, saved!.SavedAt);
        Assert.Equal(first.Slots, saved.Slots);
        Assert.Equal(first.Items, saved.Items);
        Assert.Contains(saved.Items, item => item.PbiId == OpenPbi && item.Late);
        Assert.Equal(1, await SaveCountAsync());
    }

    [Fact]
    public async System.Threading.Tasks.Task A_later_save_replaces_the_slots_and_keeps_the_locked_ones()
    {
        var slot = new SlotLock(OpenPbi, null, "implement", SlotKinds.User, new DateTimeOffset(Utc(30, 13)), new DateTimeOffset(Utc(30, 14)));

        await SaveAsync([slot]);
        Clock.HeldAt = new DateTimeOffset(Utc(27, 12));
        var later = await SaveAsync(null);
        var saved = await host.Host.GetAsJson<SavedWorkSchedule>(Path);

        var locked = Assert.Single(saved!.Slots, entry => entry.Locked);
        Assert.Equal((Utc(30, 13), Utc(30, 14)), (locked.StartsAt, locked.EndsAt));
        Assert.True(later.Saved);
        Assert.NotEmpty(later.Diff.RemovedSlots);
        Assert.Equal(later.Slots, saved.Slots);
        Assert.Equal(2, await SaveCountAsync());
    }

    [Fact]
    public async System.Threading.Tasks.Task The_parallel_runs_come_from_the_setting_else_the_runner_else_one()
    {
        var fallback = await ForecastAsync(Request);

        Runner.Health = new(true, [], 3, null);
        var reported = await ForecastAsync(Request);

        await SaveOperationsAsync(2);
        var saved = await ForecastAsync(Request);

        Assert.Equal((1, "fallback"), (fallback.Lanes, fallback.CapacitySource));
        Assert.Equal((3, "runner"), (reported.Lanes, reported.CapacitySource));
        Assert.Equal((2, "saved"), (saved.Lanes, saved.CapacitySource));
    }

    [Fact]
    public async System.Threading.Tasks.Task The_body_core_sends_with_counts_is_read()
    {
        var body = new
        {
            stages = new[] { new { stage = "implement", count = 12, p50 = 2.0, p80 = 3.0, calibrated = true } },
            userTotal = new { count = 0, p50 = (double?)null, p80 = (double?)null, calibrated = false },
        };

        var result = await host.Host.PostJson(body, ForecastPath).Receive<ScheduleForecast>();

        Assert.Equal((Utc(27, 8), Utc(27, 12)), (result!.Slots[0].StartsAt, result.Slots[0].EndsAt));
    }

    [Fact]
    public async System.Threading.Tasks.Task A_save_without_an_actor_or_with_an_unknown_run_is_refused()
    {
        await RefusedAsync(new SaveScheduleRequest([], Request.UserTotal, null, " ", null));
        await RefusedAsync(new SaveScheduleRequest([], Request.UserTotal, null, "planning", 987654321));

        Assert.Equal(0, await SaveCountAsync());
    }

    [Fact]
    public async System.Threading.Tasks.Task A_vault_PowerLoom_does_not_know_is_not_found()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Get.Url("/api/vaults/no-such-vault/schedule");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });
    }

    private async System.Threading.Tasks.Task<ScheduleForecast> ForecastAsync(ForecastRequest request) => (await host.Host.PostJson(request, ForecastPath).Receive<ScheduleForecast>())!;

    private async System.Threading.Tasks.Task<ScheduleForecast> SaveAsync(IReadOnlyList<SlotLock>? locks)
    {
        var request = new SaveScheduleRequest([], Request.UserTotal, locks, "planning", null);

        return (await host.Host.PutJson(request, Path).Receive<ScheduleForecast>())!;
    }

    private async System.Threading.Tasks.Task RefusedAsync(SaveScheduleRequest request)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(request).ToUrl(Path);
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });
    }

    private async System.Threading.Tasks.Task<int> SaveCountAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.ScheduleSaves.CountAsync(save => save.Vault == Vault);
    }

    private async System.Threading.Tasks.Task SaveOperationsAsync(int maxParallelRuns)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await GlobalSettings.SaveAsync(db, "operations", new SavedCapacity(maxParallelRuns), CancellationToken.None);
    }

    private async System.Threading.Tasks.Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (!await db.Vaults.AnyAsync(vault => vault.Name == Vault))
            db.Vaults.Add(new Vault { Name = Vault, Features = "{}", CreatedAt = DateTime.UtcNow });

        db.WorkItems.AddRange(Pbi(OpenPbi, PipelineStatus.Development), Pbi(ClosedPbi, PipelineStatus.Closed), Pbi(ReplacedEstimatePbi, PipelineStatus.New));
        db.PbiEstimates.AddRange(Estimate(OpenPbi, Stages, 1), Estimate(ClosedPbi, Stages, 1), Estimate(ReplacedEstimatePbi, Stages, 1), Estimate(ReplacedEstimatePbi, null, 2));
        db.LocalItems.AddRange(
            Item("AT-910002", OpenPbi, "design", ItemStatus.Done),
            Item("AT-910003", OpenPbi, "implement", ItemStatus.Done),
            Item("AT-910004", OpenPbi, "implement", ItemStatus.Blocked),
            Item(Task, null, "research", ItemStatus.Open));
        db.TaskEstimates.Add(new TaskEstimate { TaskId = Task, Agent = "research", HumanHours = 1, Stages = Stages, Basis = "test" });

        await db.SaveChangesAsync();
        await VaultSettings.SaveAsync(db, Vault, "currentSprint", Sprint, CancellationToken.None);
        await VaultSettings.SaveAsync(db, Vault, "currentSprintDates", new { path = Sprint, start = "2026-11-16", finish = "2026-11-26" }, CancellationToken.None);
    }

    private async System.Threading.Tasks.Task ForgetAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.ScheduleSlots.Where(slot => slot.Vault == Vault).ExecuteDeleteAsync();
        await db.ScheduleSaves.Where(save => save.Vault == Vault).ExecuteDeleteAsync();
        await db.TaskEstimates.Where(estimate => estimate.Task.Vault == Vault).ExecuteDeleteAsync();
        await db.PbiEstimates.Where(estimate => Pbis.Contains(estimate.PbiId)).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => item.Vault == Vault).ExecuteDeleteAsync();
        await db.WorkItems.Where(item => item.Vault == Vault).ExecuteDeleteAsync();
        await GlobalSettings.DeleteAsync(db, "operations", CancellationToken.None);
    }

    private static WorkItem Pbi(int id, PipelineStatus status) => new()
    {
        AdoId = id,
        Vault = Vault,
        Type = "Product Backlog Item",
        Title = $"PBI {id}",
        AdoState = "Committed",
        IterationPath = id == OpenPbi ? Sprint : null,
        Rev = 1,
        ContentHash = "h",
        Skills = "[]",
        ConfluencePages = "[]",
        PipelineStatus = status,
        SyncedAt = DateTime.UtcNow,
    };

    private static PbiEstimate Estimate(int pbi, string? stages, int day) => new() { PbiId = pbi, Agent = "planning", HumanHours = 1, Stages = stages, Basis = "test", CreatedAt = Utc(day, 0) };

    private static LocalItem Item(string id, int? pbi, string kind, ItemStatus status) => new()
    {
        Id = id,
        Vault = Vault,
        PbiId = pbi,
        Kind = kind,
        Status = status,
        Title = id,
        Assignee = "agent",
        HeldBy = "[]",
    };
}
