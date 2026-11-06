using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Tasks.Schedules;
using PowerLoom.Features.Tasks.Schedules.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Flows;

// A task schedule that points at a flow (user decision 2026-11-06): each tick starts an execution for a new task, none
// while the schedule's last execution still runs. The agent is disabled, so the tasks stay open and nothing runs.
[Collection(PowerLoomCollection.Name)]
public sealed class ScheduledFlowTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Builder = "sched-flow-builder";
    private const string Building = "sched-flow-building";
    private const string Reviewing = "sched-flow-reviewing";
    private const string NamePrefix = "Sched flow";
    private const int AdoId = 70511;

    private readonly FlowTestAdo _ado = new();

    public Task InitializeAsync() => SeedAsync();

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"DELETE FROM task_schedule WHERE flow_id IN (SELECT id FROM flow WHERE name LIKE {NamePrefix + "%"})");
        await db.Database.ExecuteSqlAsync($"DELETE FROM flow WHERE name LIKE {NamePrefix + "%"}");
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Builder}");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task A_schedule_of_a_flow_takes_the_first_nodes_kind_keeps_its_flow_and_is_checked_as_a_run_would_check_it()
    {
        var flow = await SaveFlowAsync("Sched flow check", TwoSteps());
        var needsPbi = await SaveFlowAsync("Sched flow needs a PBI", new FlowDefinitionInput([Trigger(), Agent("build", Building), Agent("replan", ItemKinds.Planning)], [Edge("e1", "trigger", "build"), Edge("e2", "build", "replan")]));

        Assert.Contains("Flow FL-nope isn't in vault test-vault", await RefusedAsync(Input("Nightly report") with { FlowId = "FL-nope" }, 404));
        Assert.Contains("Description: 1 to 4000 characters required", await RefusedAsync(Input("Nightly report") with { FlowId = flow.Id, Description = " " }, 400));
        Assert.Contains("Not among the vault's enabled repositories: Nope.", await RefusedAsync(Input("Nightly report") with { FlowId = flow.Id, Repos = ["Nope"] }, 400));
        Assert.Contains("""Node "replan": A planning task needs a PBI.""", await RefusedAsync(Input("Nightly report") with { FlowId = needsPbi.Id }, 400));
        Assert.Contains("Azure DevOps isn't enabled and configured", await RefusedAsync(Input("Nightly report") with { FlowId = flow.Id, Pbi = AdoId.ToString() }, 409));

        var saved = await SaveScheduleAsync(Input("Nightly report") with { FlowId = flow.Id, TaskType = "ignored" });
        var changed = await SaveScheduleAsync(Input("Nightly report") with { Id = saved.Id, Cron = "0 8 * * 1-5" });
        var row = await LoadScheduleAsync(saved.Id);

        Assert.Equal((flow.Id, "*", Building), (saved.FlowId, saved.AgentId, saved.TaskType));
        Assert.Equal((saved.Id, flow.Id, "0 8 * * 1-5", Building), (changed.Id, changed.FlowId, row.Cron, row.TaskType));
    }

    [Fact]
    public async Task A_tick_runs_the_flow_for_a_new_task_and_none_follows_while_that_execution_runs()
    {
        var flow = await SaveFlowAsync("Sched flow tick", TwoSteps());
        var schedule = await SaveScheduleAsync(Input("Nightly report") with { FlowId = flow.Id });

        var first = await TickAsync(schedule.Id);
        var executionId = first.Split(' ')[0];
        var execution = await LoadExecutionAsync(executionId);
        var task = Assert.Single(await TasksOfAsync(executionId));
        var data = JsonDocument.Parse(task.Data!).RootElement;

        Assert.Equal($"{executionId} started", first);
        Assert.StartsWith("FX-", executionId);
        Assert.Equal((flow.Id, schedule.Id, "running", "task", task.Id), (execution.FlowId, execution.ScheduleId, execution.Status, execution.TargetKind, execution.ItemId));
        Assert.Equal(($"agent:{Builder}", Building, "Nightly report", "Check the retries", ItemStatus.Open), (task.Assignee, task.Kind, task.Title, task.Body, task.Status));
        Assert.Equal((schedule.Id, executionId, "build", $"{executionId}:build", "Lists every retry"), (data.GetProperty("scheduleId").GetInt32(), Text(data, "flowExecutionId"), Text(data, "flowNodeId"), Text(data, "key"), Text(data, "doneWhen")));

        var second = await TickAsync(schedule.Id);

        Assert.Equal($"{executionId} still runs; no new execution", second);
        Assert.Equal(1, await ExecutionCountAsync(schedule.Id));
        Assert.Equal(second, (await LoadScheduleAsync(schedule.Id)).LastResult);

        await CancelAsync(executionId);

        var third = await TickAsync(schedule.Id);

        Assert.EndsWith(" started", third);
        Assert.NotEqual(executionId, third.Split(' ')[0]);
        Assert.Equal(2, await ExecutionCountAsync(schedule.Id));

        await CancelAsync(third.Split(' ')[0]);
    }

    [Fact]
    public async Task A_disabled_schedule_only_runs_on_Create_now()
    {
        var flow = await SaveFlowAsync("Sched flow disabled", TwoSteps());
        var off = await SaveScheduleAsync(Input("Paused report") with { FlowId = flow.Id, Enabled = false });
        var on = await SaveScheduleAsync(Input("Running report") with { FlowId = flow.Id });

        Assert.False(off.Enabled);
        Assert.False((await LoadScheduleAsync(off.Id)).Enabled);

        await RunScheduledTickAsync(off.Id);

        var keys = (await CronEntriesAsync()).Select(entry => entry.Key).ToList();

        Assert.DoesNotContain($"task-schedule:{off.Id}", keys);
        Assert.Contains($"task-schedule:{on.Id}", keys);
        Assert.Equal(0, await ExecutionCountAsync(off.Id));

        var now = await TickAsync(off.Id);

        Assert.EndsWith(" started", now);
        Assert.Equal(1, await ExecutionCountAsync(off.Id));

        await CancelAsync(now.Split(' ')[0]);
    }

    [Fact]
    public async Task A_flow_with_a_schedule_refuses_delete_and_a_deleted_schedule_keeps_its_execution()
    {
        var flow = await SaveFlowAsync("Sched flow delete", TwoSteps());
        var schedule = await SaveScheduleAsync(Input("Nightly report") with { FlowId = flow.Id });
        var executionId = (await TickAsync(schedule.Id)).Split(' ')[0];

        Assert.Contains("has a running execution", await RefusedDeleteAsync(flow.Id));

        await CancelAsync(executionId);

        Assert.Contains("has a schedule (Nightly report); delete it first", await RefusedDeleteAsync(flow.Id));

        await DeleteScheduleAsync(schedule.Id);

        Assert.Null((await LoadExecutionAsync(executionId)).ScheduleId);

        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/flows/{flow.Id}");
            scenario.StatusCodeShouldBeOk();
        });
    }

    [Fact]
    public async Task A_scheduled_task_can_name_a_PBI_and_a_refused_run_is_the_ticks_result()
    {
        using (var scope = host.Host.Services.CreateScope())
            await _ado.EnableAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());

        var flow = await SaveFlowAsync("Sched flow PBI", TwoSteps());
        var schedule = await SaveScheduleAsync(Input("PBI report") with { FlowId = flow.Id, Pbi = AdoId.ToString() });
        var executionId = (await TickAsync(schedule.Id)).Split(' ')[0];
        var task = Assert.Single(await TasksOfAsync(executionId));

        Assert.Equal((AdoId, Building), (task.PbiId, task.Kind));
        Assert.StartsWith($"XT-{AdoId}-", task.Id);

        await CancelAsync(executionId);

        using (var scope = host.Host.Services.CreateScope())
            await _ado.RestoreAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());

        var refused = await TickAsync(schedule.Id);

        Assert.Equal($"no execution: A PBI is an Azure DevOps work item, and Azure DevOps isn't enabled and configured in vault {PowerLoomHost.Vault}.", refused);
        Assert.Equal(refused, (await LoadScheduleAsync(schedule.Id)).LastResult);
        Assert.Equal(1, await ExecutionCountAsync(schedule.Id));
    }

    private static ScheduleInput Input(string name) => new(null, name, PowerLoomHost.Vault, "0 7 * * 1", true, "", "Check the retries", "Lists every retry", null, null);

    // trigger → build → review (all required).
    private static FlowDefinitionInput TwoSteps() => new([Trigger(), Agent("build", Building), Agent("review", Reviewing)], [Edge("e1", "trigger", "build"), Edge("e2", "build", "review")]);

    private static FlowNodeInput Trigger() => new("trigger", "trigger", null, null, null, null, new FlowPosition(40, 160));

    private static FlowNodeInput Agent(string id, string kind) => new(id, "agent", Builder, kind, "{kind} for {flow}", 1, new FlowPosition(320, 80));

    private static FlowEdgeInput Edge(string id, string from, string to) => new(id, from, to, "required");

    private static string? Text(JsonElement element, string name) => element.GetProperty(name).GetString();

    private async Task<SavedFlow> SaveFlowAsync(string name, FlowDefinitionInput definition)
    {
        return (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, definition), "/api/flows").Receive<SavedFlow>())!;
    }

    private async Task<SavedSchedule> SaveScheduleAsync(ScheduleInput input)
    {
        return (await host.Host.PutJson(input, "/api/task-schedules").Receive<SavedSchedule>())!;
    }

    private async Task<string> RefusedAsync(ScheduleInput input, int status)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(input).ToUrl("/api/task-schedules");
            scenario.StatusCodeShouldBe(status);
        });

        return await DetailOfAsync(result);
    }

    private async Task<string> RefusedDeleteAsync(string flowId)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/flows/{flowId}");
            scenario.StatusCodeShouldBe(409);
        });

        return await DetailOfAsync(result);
    }

    private static async Task<string> DetailOfAsync(IScenarioResult result)
    {
        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString() ?? "";
    }

    private async Task<string> TickAsync(int scheduleId)
    {
        return (await host.Host.PostJson(new { }, $"/api/task-schedules/{scheduleId}/tick").Receive<TickResult>())!.Result;
    }

    private async Task DeleteScheduleAsync(int scheduleId)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/task-schedules/{scheduleId}");
            scenario.StatusCodeShouldBeOk();
        });
    }

    private async Task CancelAsync(string executionId)
    {
        await host.Host.PostJson(new { }, $"/api/flow-executions/{executionId}/cancel").Receive<FlowExecutionView>();
    }

    // What the cron does at a schedule's time: the message's handler, which leaves a disabled schedule alone.
    private async Task RunScheduledTickAsync(int scheduleId)
    {
        using var scope = host.Host.Services.CreateScope();
        var services = scope.ServiceProvider;

        await CreateScheduledTaskHandler.Handle(new CreateScheduledTask(scheduleId), services.GetRequiredService<TaskScheduling>(), services.GetRequiredService<PowerLoomDbContext>(), NullLogger<CreateScheduledTask>.Instance, CancellationToken.None);
    }

    private async Task<IReadOnlyList<CronEntry>> CronEntriesAsync()
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<TaskScheduleCronSource>().Single();

        return await source.EntriesAsync(CancellationToken.None);
    }

    private async Task<int> ExecutionCountAsync(int scheduleId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.CountAsync(execution => execution.ScheduleId == scheduleId);
    }

    private async Task<TaskSchedule> LoadScheduleAsync(int id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().TaskSchedules.AsNoTracking().SingleAsync(row => row.Id == id);
    }

    private async Task<FlowExecution> LoadExecutionAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().SingleAsync(row => row.Id == id);
    }

    private async Task<List<LocalItem>> TasksOfAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await FlowExecutionTasks.LoadAllAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), executionId, CancellationToken.None);
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = JsonSerializer.Serialize(new { id = Builder, label = Builder, enabled = false, handles = new[] { Building, Reviewing, ItemKinds.Planning }, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Builder}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");

        if (!await db.WorkItems.AnyAsync(row => row.AdoId == AdoId))
            db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Scheduled flow PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }
}
