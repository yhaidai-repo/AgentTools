using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Flows;

// A flow starts on any agent task no agent works on and no active execution holds (user decision 2026-11-19): done, blocked,
// cancelled and failed tasks are reopened by the claim, with a fresh start. The agent is disabled, so the tasks stay open.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowStartsOnStoppedTasksTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Worker = "stopped-start-worker";
    private const string Work = "stopped-start-work";

    private readonly FlowTestAdo _ado = new();

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedAgentAsync(db);
        await _ado.EnableAsync(db);
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await FlowTestExecutions.CancelActiveAsync(db);
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Worker}");
        await _ado.RestoreAsync(db);
    }

    [Theory]
    [InlineData("SS-DONE-1", ItemStatus.Done)]
    [InlineData("SS-CANCELLED-1", ItemStatus.Cancelled)]
    [InlineData("SS-BLOCKED-1", ItemStatus.Blocked)]
    public async Task A_flow_starts_on_a_task_that_is_not_open_and_reopens_it_with_a_fresh_start(string taskId, ItemStatus status)
    {
        await SeedTaskAsync(taskId, status);

        var flow = await SaveFlowAsync($"Start on {taskId}");
        var execution = await RunAsync(flow.Id, taskId);
        var task = await LoadTaskAsync(taskId);

        Assert.Equal(("running", taskId), (execution.Status, execution.ItemId));
        Assert.Equal((ItemStatus.Open, 0, "[]", null, execution.Id), (task.Status, task.Attempts, task.HeldBy, task.HandedOnAt, task.FlowExecutionId));
        Assert.Null(task.ClosedAt);
        Assert.False(task.StartOver);
    }

    [Fact]
    public async Task The_claim_writes_the_status_change_to_the_history_and_none_for_an_open_task()
    {
        await SeedTaskAsync("SS-HISTORY-1", ItemStatus.Cancelled);
        await SeedTaskAsync("SS-HISTORY-2", ItemStatus.Open);

        var flow = await SaveFlowAsync("History");

        await RunAsync(flow.Id, "SS-HISTORY-1");
        await RunAsync(flow.Id, "SS-HISTORY-2");

        var change = Assert.Single(await HistoryOfAsync("SS-HISTORY-1"));

        Assert.Equal(("cancelled", "open", "human"), (change.FromStatus, change.ToStatus, change.Actor));
        Assert.Empty(await HistoryOfAsync("SS-HISTORY-2"));
    }

    [Fact]
    public async Task The_claim_drops_the_flow_markers_of_an_earlier_run_and_keeps_the_rest_of_the_data()
    {
        const string stale = """{"createdBy":"user","note":"kept","flowNodeId":"old","flowId":"old-flow","flowVersion":9,"key":"FX-OLD:old","flowRound":3,"readsReview":true,"startedOverFrom":"FX-OLD"}""";

        await SeedTaskAsync("SS-MARKERS-1", ItemStatus.Done, data: stale);

        var flow = await SaveFlowAsync("Markers");

        await RunAsync(flow.Id, "SS-MARKERS-1");

        var data = JsonDocument.Parse((await LoadTaskAsync("SS-MARKERS-1")).Data!).RootElement;

        Assert.Equal(("work", flow.Id, "kept"), (data.GetProperty("flowNodeId").GetString(), data.GetProperty("flowId").GetString(), data.GetProperty("note").GetString()));
        Assert.False(data.TryGetProperty("flowRound", out _));
        Assert.False(data.TryGetProperty("readsReview", out _));
        Assert.False(data.TryGetProperty("startedOverFrom", out _));
    }

    [Fact]
    public async Task A_task_of_a_finished_execution_starts_another_flow_and_the_old_execution_still_loads()
    {
        await SeedTaskAsync("SS-AGAIN-1", ItemStatus.Open);

        var flow = await SaveFlowAsync("Start twice");
        var first = await RunAsync(flow.Id, "SS-AGAIN-1");

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{first.Id}/cancel").Receive<FlowExecutionView>();

        var second = await RunAsync(flow.Id, "SS-AGAIN-1");

        Assert.Equal(second.Id, (await LoadTaskAsync("SS-AGAIN-1")).FlowExecutionId);

        var (oldTasks, oldView, newTasks) = await LoadBothAsync(first.Id, second.Id);

        Assert.Empty(oldTasks.All);
        Assert.Equal("cancelled", oldView.Status);
        Assert.Equal("SS-AGAIN-1", newTasks.Of("work")!.Id);
    }

    [Fact]
    public async Task A_task_re_run_refuses_a_task_of_a_finished_execution_and_a_cancelled_task_waiting_for_its_flow()
    {
        await SeedTaskAsync("SS-FINISHED-1", ItemStatus.Open);
        await SeedTaskAsync("SS-WAITING-1", ItemStatus.Cancelled, data: """{"createdBy":"user","forFlow":"some-flow"}""");

        var flow = await SaveFlowAsync("Finished");
        var execution = await RunAsync(flow.Id, "SS-FINISHED-1");

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();

        var finished = await RerunAsync("SS-FINISHED-1");
        var waiting = await RerunAsync("SS-WAITING-1");

        Assert.Equal($"SS-FINISHED-1 belongs to flow execution {execution.Id}, which is finished: continue that execution (its Continue reopens the step), or start a flow on the task.", finished.Problem!.Detail);
        Assert.Equal("SS-WAITING-1 waits for flow some-flow; run it from that flow's Run popover.", waiting.Problem!.Detail);
        Assert.Equal(ItemStatus.Cancelled, (await LoadTaskAsync("SS-WAITING-1")).Status);
    }

    [Fact]
    public async Task A_step_of_a_finished_execution_that_is_not_its_target_is_refused_a_flow_start()
    {
        await SeedTaskAsync("SS-TARGET-1", ItemStatus.Open);
        await SeedTaskAsync("SS-STEP-1", ItemStatus.Done);

        var flow = await SaveFlowAsync("Mid node");
        var execution = await RunAsync(flow.Id, "SS-TARGET-1");

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
        await MoveToExecutionAsync("SS-STEP-1", execution.Id);

        Assert.Equal($"Task SS-STEP-1 is a step of the finished flow execution {execution.Id}, not its target: use Continue or Re-run on {execution.Id} instead.", await RefusedAsync(flow.Id, "SS-STEP-1"));
        Assert.Equal(execution.Id, (await LoadTaskAsync("SS-STEP-1")).FlowExecutionId);
    }

    [Fact]
    public async Task Re_running_an_execution_whose_target_task_moved_to_another_is_refused_and_says_where()
    {
        await SeedTaskAsync("SS-MOVED-1", ItemStatus.Open);

        var flow = await SaveFlowAsync("Moved");
        var first = await RunAsync(flow.Id, "SS-MOVED-1");

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{first.Id}/cancel").Receive<FlowExecutionView>();

        var second = await RunAsync(flow.Id, "SS-MOVED-1");
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new RerunFlowExecutionInput(PowerLoomHost.Vault)).ToUrl($"/api/flow-executions/{first.Id}/rerun");
            scenario.StatusCodeShouldBe(409);
        });

        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        Assert.Equal($"Execution {first.Id}'s task SS-MOVED-1 moved to {second.Id}: use Re-run (it copies the task) or run {second.Id}.", problem.RootElement.GetProperty("detail").GetString());
    }

    private async Task MoveToExecutionAsync(string taskId, string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.FlowExecutionId, executionId));
    }

    private async Task<PowerLoom.Contracts.Outcome<string>> RerunAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await TaskRerun.RerunAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), null, taskId, startOver: false, CancellationToken.None);
    }

    private async Task<(FlowExecutionTasks Old, FlowExecutionView OldView, FlowExecutionTasks New)> LoadBothAsync(string oldId, string newId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var old = await db.FlowExecutions.AsNoTracking().SingleAsync(row => row.Id == oldId);
        var current = await db.FlowExecutions.AsNoTracking().SingleAsync(row => row.Id == newId);
        var oldTasks = await FlowExecutionTasks.LoadAsync(db, old, FlowGraph.Of(FlowJson.Parse(old.Definition)), CancellationToken.None);
        var view = await scope.ServiceProvider.GetRequiredService<FlowExecutions>().ViewAsync(old, CancellationToken.None);
        var newTasks = await FlowExecutionTasks.LoadAsync(db, current, FlowGraph.Of(FlowJson.Parse(current.Definition)), CancellationToken.None);

        return (oldTasks, view, newTasks);
    }

    [Fact]
    public async Task A_task_in_progress_a_task_of_an_active_execution_and_a_human_task_are_refused()
    {
        await SeedTaskAsync("SS-RUNNING-1", ItemStatus.InProgress);
        await SeedTaskAsync("SS-HUMAN-1", ItemStatus.Done, assignee: "human");
        await SeedTaskAsync("SS-HELD-1", ItemStatus.Open);

        var flow = await SaveFlowAsync("Refusals");
        var held = await RunAsync(flow.Id, "SS-HELD-1");

        Assert.Contains("is in-progress; a flow starts only on a task no agent works on", await RefusedAsync(flow.Id, "SS-RUNNING-1"));
        Assert.Contains("is assigned to human, not to an agent", await RefusedAsync(flow.Id, "SS-HUMAN-1"));
        Assert.Contains($"{held.Id} (flow \"Refusals\") is still active on task SS-HELD-1", await RefusedAsync(flow.Id, "SS-HELD-1"));
        Assert.Equal(ItemStatus.InProgress, (await LoadTaskAsync("SS-RUNNING-1")).Status);
        Assert.Equal(ItemStatus.Done, (await LoadTaskAsync("SS-HUMAN-1")).Status);
    }

    private async Task<FlowExecutionView> RunAsync(string flowId, string taskId)
    {
        return (await host.Host.PostJson(Run(taskId), $"/api/flows/{flowId}/run").Receive<FlowExecutionView>())!;
    }

    private async Task<string> RefusedAsync(string flowId, string taskId)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(Run(taskId)).ToUrl($"/api/flows/{flowId}/run");
            scenario.StatusCodeShouldBe(409);
        });

        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString() ?? "";
    }

    private async Task<SavedFlow> SaveFlowAsync(string name)
    {
        var node = new FlowNodeInput("work", "agent", Worker, Work, "{kind} for {flow}", 1, new FlowPosition(0, 0));

        return (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, new FlowDefinitionInput([node], [])), "/api/flows").Receive<SavedFlow>())!;
    }

    private async Task<LocalItem> LoadTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task SeedTaskAsync(string id, ItemStatus status, string assignee = "agent:*", string data = """{"createdBy":"user","repos":[]}""")
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = "planning", Vault = PowerLoomHost.Vault, Title = $"Task {id}", Body = "Do it", Status = status, Assignee = assignee, Attempts = 2, HeldBy = """["A check failed."]""", HandedOnAt = DateTime.UtcNow, ClosedAt = DateTime.UtcNow, StartOver = true, Data = data });
        await db.SaveChangesAsync();
    }

    private async Task<List<StatusHistory>> HistoryOfAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityId == taskId).ToListAsync();
    }

    private static Task SeedAgentAsync(PowerLoomDbContext db)
    {
        var definition = JsonSerializer.Serialize(new { id = Worker, label = Worker, enabled = false, handles = new[] { Work }, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        return db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Worker}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private static RunFlowInput Run(string taskId) => new(PowerLoomHost.Vault, new FlowTargetInput("task", null, taskId));
}
