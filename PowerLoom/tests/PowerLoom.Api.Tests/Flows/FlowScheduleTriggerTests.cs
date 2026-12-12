using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Vaults;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Flows;

// The Schedule trigger: the flow's own cron, saved with the flow and read in its vault's Work hours zone (the flow has no zone of its own); the latest occurrence up to a tick that was not run yet
// runs the flow on a new task named after the flow and that occurrence's date, once however long the API was down, and is skipped while
// the previous scheduled execution is active.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowScheduleTriggerTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "schedule-trigger-agent";
    private const string Prefix = "Flow schedule ";
    private const string Tokyo = "Asia/Tokyo";
    private const string NineInTheMorning = "0 9 * * *";

    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    private static readonly DateTime Nov1 = new(2026, 11, 1, 0, 0, 0, DateTimeKind.Utc);

    public Task InitializeAsync()
    {
        return WithDbAsync(db => db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {JsonSerializer.Serialize(new { id = Agent, label = Agent, enabled = false, handles = new[] { "planning" } })}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition"));
    }

    public async Task DisposeAsync()
    {
        await TestVaultZone.ResetAsync(host);
        await WithDbAsync(async db =>
        {
            var flows = await db.Flows.Where(flow => flow.Name.StartsWith(Prefix)).Select(flow => flow.Id).ToListAsync();

            await db.FlowTriggerEvents.Where(row => row.Trigger == FlowTriggers.Schedule).ExecuteDeleteAsync();
            await db.FlowExecutions.Where(execution => flows.Contains(execution.FlowId)).ExecuteDeleteAsync();
            await db.Flows.Where(flow => flows.Contains(flow.Id)).ExecuteDeleteAsync();
            await db.LocalItems.Where(item => item.Title.StartsWith(Prefix)).ExecuteDeleteAsync();
            await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
        });
    }

    [Fact]
    public async Task A_flow_saves_its_schedule_with_the_trigger_keeps_it_when_a_save_leaves_it_out_and_drops_it_with_another_trigger()
    {
        var created = await SaveAsync(null, "Flow schedule save", FlowTriggers.Schedule, new FlowSchedule("  0 9 * * 1-5 "));
        var savedAt = FlowScheduleJson.SavedAtOf((await LoadFlowAsync(created.Id)).Schedule);
        var kept = await SaveAsync(created.Id, "Flow schedule save", null, null);
        var keptAt = FlowScheduleJson.SavedAtOf((await LoadFlowAsync(created.Id)).Schedule);
        var changed = await SaveAsync(created.Id, "Flow schedule save", FlowTriggers.Schedule, new FlowSchedule("30 6 * * *"));
        var stored = (await LoadFlowAsync(created.Id)).Schedule;
        var dropped = await SaveAsync(created.Id, "Flow schedule save", FlowTriggers.PrAssigned, new FlowSchedule("30 6 * * *"));

        Assert.Equal(new FlowSchedule("0 9 * * 1-5"), created.Schedule);
        Assert.Equal((FlowTriggers.Schedule, new FlowSchedule("0 9 * * 1-5")), (kept.Trigger, kept.Schedule));
        Assert.Equal(new FlowSchedule("30 6 * * *"), changed.Schedule);
        Assert.Equal(new FlowSchedule("30 6 * * *"), FlowScheduleJson.Parse(stored));
        Assert.Equal(savedAt, keptAt);
        Assert.True(savedAt > DateTime.UtcNow.AddMinutes(-5));
        Assert.True(FlowScheduleJson.SavedAtOf(stored) >= savedAt);
        Assert.Equal((FlowTriggers.PrAssigned, (FlowSchedule?)null, (string?)null), (dropped.Trigger, dropped.Schedule, (await LoadFlowAsync(created.Id)).Schedule));
    }

    [Fact]
    public async Task A_schedule_flow_without_a_valid_cron_is_refused()
    {
        Assert.Contains("needs a schedule", await RefusedAsync("Flow schedule none", null));
        Assert.Contains("\"every day\" isn't a cron expression", await RefusedAsync("Flow schedule cron", new FlowSchedule("every day")));
    }

    [Fact]
    public async Task A_time_zone_sent_with_the_schedule_is_ignored_and_not_stored()
    {
        var body = JsonSerializer.SerializeToNode(Input(null, "Flow schedule old client", FlowTriggers.Schedule, new FlowSchedule("0 9 * * *")), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

        body["schedule"]!["timeZone"] = "Mars/Base";

        var saved = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(body).ToUrl("/api/flows");
            scenario.StatusCodeShouldBeOk();
        });
        var flow = (await saved.ReadAsJsonAsync<SavedFlow>())!;

        Assert.Equal(new FlowSchedule("0 9 * * *"), flow.Schedule);
        Assert.DoesNotContain("timeZone", (await LoadFlowAsync(flow.Id)).Schedule);
    }

    [Theory]
    [InlineData("*/5 * * * *")]
    [InlineData("0,10 * * * *")]
    [InlineData("* * * * *")]
    public async Task A_schedule_that_fires_more_often_than_every_15_minutes_is_refused_and_one_every_15_is_kept(string cron)
    {
        Assert.Contains("runs more often than every 15 minutes", await RefusedAsync("Flow schedule fast", new FlowSchedule(cron)));

        var kept = await SaveAsync(null, "Flow schedule slowest", FlowTriggers.Schedule, new FlowSchedule("*/15 0-3 * * *"));

        Assert.Equal("*/15 0-3 * * *", kept.Schedule!.Cron);
    }

    [Fact]
    public async Task A_flow_saved_before_the_limit_can_be_saved_as_it_is_or_taken_off_the_schedule_but_not_changed_or_put_back_on_it()
    {
        var frequent = new FlowSchedule("*/5 * * * *");
        var created = await SaveAsync(null, "Flow schedule before the limit", FlowTriggers.Schedule, new FlowSchedule("0 9 * * *"));

        await WithDbAsync(db => db.Database.ExecuteSqlAsync($"UPDATE flow SET schedule = {FlowScheduleJson.Stamped(frequent, null, DateTime.UtcNow)}::jsonb WHERE id = {created.Id}"));

        var asItIs = await SaveAsync(created.Id, "Flow schedule before the limit", FlowTriggers.Schedule, frequent);
        var changed = await RefusedAsync(created.Id, "Flow schedule before the limit", new FlowSchedule("*/10 * * * *"));
        var off = await SaveAsync(created.Id, "Flow schedule before the limit", FlowTriggers.PrAssigned, null);
        var putBack = await RefusedAsync(created.Id, "Flow schedule before the limit", frequent);

        Assert.Equal(frequent, asItIs.Schedule);
        Assert.Contains("runs more often than every 15 minutes", changed);
        Assert.Equal(FlowTriggers.PrAssigned, off.Trigger);
        Assert.Contains("runs more often than every 15 minutes", putBack);
    }

    [Fact]
    public async Task A_schedule_firing_more_than_once_a_day_puts_the_local_time_in_the_task_title_and_a_daily_one_only_the_date()
    {
        var hourly = await ScheduledAsync("Flow schedule six-hourly", "0 */6 * * *", Tokyo, Nov1);
        var daily = await ScheduledAsync("Flow schedule once a day", "0 9 * * *", Tokyo, Nov1);
        var entries = await EntriesAsync(new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero));

        Assert.Equal("Flow schedule six-hourly 2026-12-01 06:00", TitleOf(entries, hourly));
        Assert.Equal("Flow schedule once a day 2026-12-01", TitleOf(entries, daily));
    }

    [Fact]
    public async Task A_flow_whose_stored_schedule_cannot_be_read_is_skipped_and_the_other_schedules_still_run()
    {
        var good = await ScheduledAsync("Flow schedule readable", "0 9 * * *", "UTC", Nov1);
        var empty = (await SaveAsync(null, "Flow schedule empty", FlowTriggers.Schedule, new FlowSchedule("0 9 * * *"))).Id;
        var broken = (await SaveAsync(null, "Flow schedule broken", FlowTriggers.Schedule, new FlowSchedule("0 9 * * *"))).Id;
        var missing = (await SaveAsync(null, "Flow schedule missing", FlowTriggers.Schedule, new FlowSchedule("0 9 * * *"))).Id;

        await WithDbAsync(async db =>
        {
            await db.Database.ExecuteSqlAsync($"UPDATE flow SET schedule = '{{}}'::jsonb WHERE id = {empty}");
            await db.Database.ExecuteSqlAsync($"UPDATE flow SET schedule = '\"oops\"'::jsonb WHERE id = {broken}");
            await db.Database.ExecuteSqlAsync($"UPDATE flow SET schedule = NULL WHERE id = {missing}");
        });

        var keys = (await EntriesAsync(new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero))).Select(entry => entry.Key).ToList();

        Assert.Contains($"flow-schedule:{good}", keys);
        Assert.DoesNotContain(keys, key => key == $"flow-schedule:{empty}" || key == $"flow-schedule:{broken}" || key == $"flow-schedule:{missing}");
    }

    [Fact]
    public async Task The_tick_reads_a_schedule_flows_cron_in_its_vaults_zone_and_names_the_task_after_the_flow_and_the_local_date()
    {
        var flowId = await ScheduledAsync("Flow schedule daily", NineInTheMorning, Tokyo, Nov1);
        await SaveAsync(null, "Flow schedule not scheduled", FlowTriggers.PrAssigned, null);
        var before = await EntriesAsync(new DateTimeOffset(2026, 12, 1, 22, 30, 0, TimeSpan.Zero));
        var entry = Assert.Single(before, candidate => candidate.Key == $"flow-schedule:{flowId}");
        var raised = Assert.IsType<SyncTriggerRaised>(entry.Message);

        Assert.True(CronDue.IsDue(entry.Cron, new DateTimeOffset(2026, 12, 1, 22, 30, 0, TimeSpan.Zero), entry.TimeZone));
        Assert.Equal((PowerLoomHost.Vault, FlowTriggers.Schedule, $"{flowId}:202612010000"), (raised.Vault, raised.Trigger, raised.SubjectKey));
        Assert.Equal(("Flow schedule daily 2026-12-01", flowId), (raised.Payload.Title, raised.Payload.FlowId));
        Assert.DoesNotContain(before, candidate => candidate.Key.Contains("not scheduled"));
        Assert.Equal("Flow schedule daily 2026-12-02", TitleOf(await EntriesAsync(new DateTimeOffset(2026, 12, 2, 0, 0, 0, TimeSpan.Zero)), flowId));
    }

    [Fact]
    public async Task A_tick_runs_the_flow_on_a_new_task_named_after_the_occurrence_and_a_tick_after_it_runs_nothing()
    {
        var flowId = await ScheduledAsync("Flow schedule ticked", NineInTheMorning, Tokyo, Nov1);

        await TickAsync(new DateTimeOffset(2026, 12, 2, 0, 0, 0, TimeSpan.Zero));

        var execution = Assert.Single(await ExecutionsAsync(flowId));
        var task = await LoadTaskAsync(execution.ItemId!);
        var raised = Assert.Single(await EventsAsync(flowId));

        Assert.Equal(("task", FlowStatuses.Running, raised.Id), (execution.TargetKind, execution.Status, execution.TriggerEventId));
        Assert.Equal(("Flow schedule ticked 2026-12-02", (int?)null), (task.Title, task.PbiId));
        Assert.Equal($"{flowId}:202612020000", raised.SubjectKey);

        await TickAsync(new DateTimeOffset(2026, 12, 2, 0, 1, 0, TimeSpan.Zero));
        await TickAsync(new DateTimeOffset(2026, 12, 2, 8, 0, 0, TimeSpan.Zero));

        Assert.Single(await ExecutionsAsync(flowId));
        Assert.Single(await EventsAsync(flowId));
    }

    [Fact]
    public async Task After_downtime_across_one_occurrence_it_runs_once_at_the_restart_with_the_occurrences_date()
    {
        var flowId = await ScheduledAsync("Flow schedule downtime", NineInTheMorning, "UTC", Nov1);

        await TickAsync(new DateTimeOffset(2026, 11, 30, 9, 0, 0, TimeSpan.Zero));
        await CancelAllAsync(flowId);
        await TickAsync(new DateTimeOffset(2026, 12, 1, 9, 30, 0, TimeSpan.Zero));
        await TickAsync(new DateTimeOffset(2026, 12, 1, 9, 31, 0, TimeSpan.Zero));

        var executions = await ExecutionsAsync(flowId);

        Assert.Equal(["Flow schedule downtime 2026-11-30", "Flow schedule downtime 2026-12-01"], await TitlesAsync(executions));
        Assert.Equal([$"{flowId}:202611300900", $"{flowId}:202612010900"], (await EventsAsync(flowId)).Select(row => row.SubjectKey));
    }

    [Fact]
    public async Task After_downtime_across_three_occurrences_it_still_runs_once_for_the_latest()
    {
        var flowId = await ScheduledAsync("Flow schedule long downtime", NineInTheMorning, "UTC", Nov1);

        await TickAsync(new DateTimeOffset(2026, 11, 30, 9, 0, 0, TimeSpan.Zero));
        await CancelAllAsync(flowId);
        await TickAsync(new DateTimeOffset(2026, 12, 4, 9, 30, 0, TimeSpan.Zero));
        await TickAsync(new DateTimeOffset(2026, 12, 4, 9, 31, 0, TimeSpan.Zero));

        Assert.Equal(["Flow schedule long downtime 2026-11-30", "Flow schedule long downtime 2026-12-04"], await TitlesAsync(await ExecutionsAsync(flowId)));
        Assert.Equal([$"{flowId}:202611300900", $"{flowId}:202612040900"], (await EventsAsync(flowId)).Select(row => row.SubjectKey));
    }

    [Fact]
    public async Task A_schedule_saved_at_ten_for_nine_does_not_run_for_the_nine_before_it_was_saved_but_does_for_the_next()
    {
        var flowId = await ScheduledAsync("Flow schedule saved late", NineInTheMorning, "UTC", new DateTime(2026, 12, 1, 10, 0, 0, DateTimeKind.Utc));

        await TickAsync(new DateTimeOffset(2026, 12, 1, 10, 5, 0, TimeSpan.Zero));

        Assert.Empty(await ExecutionsAsync(flowId));

        await TickAsync(new DateTimeOffset(2026, 12, 2, 9, 0, 0, TimeSpan.Zero));

        Assert.Equal(["Flow schedule saved late 2026-12-02"], await TitlesAsync(await ExecutionsAsync(flowId)));
    }

    [Fact]
    public async Task An_occurrence_already_recorded_does_not_run_a_second_time_even_when_its_execution_has_ended()
    {
        var flowId = await ScheduledAsync("Flow schedule recorded", NineInTheMorning, "UTC", Nov1);

        await TickAsync(new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero));
        await CancelAllAsync(flowId);
        await TickAsync(new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero));
        await TickAsync(new DateTimeOffset(2026, 12, 1, 23, 59, 0, TimeSpan.Zero));

        Assert.Single(await ExecutionsAsync(flowId));
        Assert.Empty(await FlowEntriesAsync(flowId, new DateTimeOffset(2026, 12, 1, 23, 59, 0, TimeSpan.Zero)));
    }

    [Fact]
    public async Task A_run_in_a_clock_changes_skipped_hour_happens_once_at_the_end_of_the_gap()
    {
        var flowId = await ScheduledAsync("Flow schedule new york", "30 2 * * *", "America/New_York", new DateTime(2026, 3, 7, 12, 0, 0, DateTimeKind.Utc));

        Assert.Empty(await FlowEntriesAsync(flowId, new DateTimeOffset(2026, 3, 8, 6, 59, 0, TimeSpan.Zero)));

        var entry = Assert.Single(await EntriesAsync(new DateTimeOffset(2026, 3, 8, 7, 0, 0, TimeSpan.Zero)), candidate => candidate.Key == $"flow-schedule:{flowId}");

        Assert.Equal($"{flowId}:202603080700", ((SyncTriggerRaised)entry.Message).SubjectKey);
        Assert.Equal("Flow schedule new york 2026-03-08", TitleOf([entry], flowId));
    }

    [Fact]
    public async Task A_tick_is_skipped_while_the_previous_scheduled_execution_is_active_and_runs_again_once_it_has_ended()
    {
        var flowId = await ScheduledAsync("Flow schedule busy", "*/15 * * * *", "UTC", Nov1);

        await HandleTickAsync(flowId, new DateTimeOffset(2026, 12, 1, 8, 0, 0, TimeSpan.Zero));
        var first = Assert.Single(await ExecutionsAsync(flowId));

        await HandleTickAsync(flowId, new DateTimeOffset(2026, 12, 1, 8, 15, 0, TimeSpan.Zero));

        var events = await EventsAsync(flowId);

        Assert.Equal(first.Id, Assert.Single(await ExecutionsAsync(flowId)).Id);
        Assert.Equal(["started", "skipped"], events.Select(row => row.Outcome));
        Assert.Contains($"the previous scheduled execution {first.Id} is still active", events[1].Detail);

        await CancelAsync(first.Id);
        await HandleTickAsync(flowId, new DateTimeOffset(2026, 12, 1, 8, 30, 0, TimeSpan.Zero));

        Assert.Equal(2, (await ExecutionsAsync(flowId)).Count);
    }

    [Fact]
    public async Task An_execution_started_by_hand_does_not_make_a_tick_skip()
    {
        var flowId = await ScheduledAsync("Flow schedule by hand", "*/15 * * * *", "UTC", Nov1);
        var target = new FlowTargetInput(FlowTargetKinds.NewTask, null, null, "By hand", "Started by hand.");

        await host.Host.PostJson(new RunFlowInput(PowerLoomHost.Vault, target), $"/api/flows/{flowId}/run").Receive<FlowExecutionView>();
        await HandleTickAsync(flowId, new DateTimeOffset(2026, 12, 1, 8, 0, 0, TimeSpan.Zero));

        Assert.Equal(2, (await ExecutionsAsync(flowId)).Count);
    }

    // A flow with the Schedule trigger in a vault that works in `zone`, whose schedule was saved at `savedAt`, which decides the occurrences that count.
    private async Task<string> ScheduledAsync(string name, string cron, string zone, DateTime savedAt)
    {
        await TestVaultZone.SetAsync(host, zone);

        var flowId = (await SaveAsync(null, name, FlowTriggers.Schedule, new FlowSchedule(cron))).Id;
        var stored = JsonSerializer.Serialize(new { cron, savedAt }, new JsonSerializerOptions(JsonSerializerDefaults.Web));

        await WithDbAsync(db => db.Database.ExecuteSqlAsync($"UPDATE flow SET schedule = {stored}::jsonb WHERE id = {flowId}"));

        return flowId;
    }

    // One tick of the ticker, as the host runs it: what it publishes is handled before this returns.
    private Task TickAsync(DateTimeOffset minute)
    {
        var ticker = host.Host.Services.GetRequiredService<ScheduleTicker>();

        return host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => ticker.TickAsync(minute, CancellationToken.None));
    }

    private async Task CancelAllAsync(string flowId)
    {
        foreach (var execution in await ExecutionsAsync(flowId))
        {
            await CancelAsync(execution.Id);
        }
    }

    private async Task<List<string>> TitlesAsync(List<FlowExecution> executions)
    {
        var titles = new List<string>();

        foreach (var execution in executions)
        {
            titles.Add((await LoadTaskAsync(execution.ItemId!)).Title);
        }

        return titles;
    }

    private async Task<IReadOnlyList<CronEntry>> FlowEntriesAsync(string flowId, DateTimeOffset minute)
    {
        return (await EntriesAsync(minute)).Where(entry => entry.Key == $"flow-schedule:{flowId}").ToList();
    }

    private static string TitleOf(IReadOnlyList<CronEntry> entries, string flowId)
    {
        return ((SyncTriggerRaised)entries.Single(entry => entry.Key == $"flow-schedule:{flowId}").Message).Payload.Title;
    }

    private async Task HandleTickAsync(string flowId, DateTimeOffset minute)
    {
        var entry = (await EntriesAsync(minute)).Single(candidate => candidate.Key == $"flow-schedule:{flowId}");

        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<FlowTriggerRuns>().HandleAsync((SyncTriggerRaised)entry.Message, CancellationToken.None);
    }

    private async Task<IReadOnlyList<CronEntry>> EntriesAsync(DateTimeOffset minute)
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<FlowScheduleCronSource>().Single();

        return await source.EntriesAtAsync(minute, CancellationToken.None);
    }

    private async Task<SavedFlow> SaveAsync(string? id, string name, string? trigger, FlowSchedule? schedule)
    {
        var saved = await host.Host.PutJson(Input(id, name, trigger, schedule), "/api/flows").Receive<SavedFlow>();

        return saved!;
    }

    private Task<string> RefusedAsync(string name, FlowSchedule? schedule) => RefusedAsync(null, name, schedule);

    private async Task<string> RefusedAsync(string? id, string name, FlowSchedule? schedule)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(Input(id, name, FlowTriggers.Schedule, schedule)).ToUrl("/api/flows");
            scenario.StatusCodeShouldBe(400);
        });
        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString() ?? "";
    }

    private static FlowInput Input(string? id, string name, string? trigger, FlowSchedule? schedule)
    {
        var node = new FlowNodeInput("start", "agent", Agent, "planning", "{kind}", 1, new FlowPosition(0, 0));

        return new FlowInput(id, PowerLoomHost.Vault, name, new FlowDefinitionInput([node], []), trigger, Schedule: schedule);
    }

    private Task CancelAsync(string executionId)
    {
        return host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{executionId}/cancel").Receive<FlowExecutionView>();
    }

    private async Task<Flow> LoadFlowAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Flows.AsNoTracking().SingleAsync(flow => flow.Id == id);
    }

    private async Task<LocalItem> LoadTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<List<FlowExecution>> ExecutionsAsync(string flowId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().Where(execution => execution.FlowId == flowId).OrderBy(execution => execution.StartedAt).ToListAsync();
    }

    private async Task<List<FlowTriggerEvent>> EventsAsync(string flowId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowTriggerEvents.AsNoTracking().Where(row => row.Trigger == FlowTriggers.Schedule && row.SubjectKey.StartsWith(flowId + ":")).OrderBy(row => row.Id).ToListAsync();
    }

    private async Task WithDbAsync(Func<PowerLoomDbContext, Task> action)
    {
        using var scope = host.Host.Services.CreateScope();

        await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
