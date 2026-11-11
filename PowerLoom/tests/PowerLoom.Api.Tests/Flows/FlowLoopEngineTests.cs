using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Flows;

// Loops in the engine (PowerLoom Flow, 2026-11-11): develop → review (required), review → develop (optional, the call that goes
// another round), review → release (optional, the step after the loop). Round n of a node is the task `<FX>:<node>:r<n>` (round 1
// keeps the plain key) with `data.flowRound`; the agents' hand-offs that create those tasks are packages/agents' commitCreatedTasks
// (flowCalls.test.ts), so the tests write them as the runner would. The agent is disabled, so the tasks stay open until a test
// ends them.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowLoopEngineTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Builder = "flow-loop-builder";
    private const string Developing = "flow-loop-develop";
    private const string Reviewing = "flow-loop-review";
    private const string Releasing = "flow-loop-release";
    private const int AdoId = 70413;

    private readonly FlowTestAdo _ado = new();

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = JsonSerializer.Serialize(new { id = Builder, label = Builder, enabled = false, handles = new[] { Developing, Reviewing, Releasing }, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Builder}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
        await _ado.EnableAsync(db);

        if (!await db.WorkItems.AnyAsync(row => row.AdoId == AdoId))
            db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Flow loop PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.FlowExecutions.Where(execution => execution.Status == FlowStatuses.Running).ExecuteUpdateAsync(set => set.SetProperty(execution => execution.Status, FlowStatuses.Cancelled));
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Builder}");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task A_save_writes_the_loop_with_the_maximum_given_and_the_first_task_records_round_one()
    {
        var flow = await SaveFlowAsync("Loop saved", DevelopReview() with { Loops = [new FlowLoopInput("e2", 5)] });
        var loop = Assert.Single(flow.Definition.Loops!);

        Assert.Equal(("e2", 5, "develop", "develop,review"), (loop.ClosingEdge, loop.Max, loop.Entry, string.Join(",", loop.Nodes!)));

        var execution = await RunAsync(flow.Id);
        var develop = Assert.Single(await TasksOfAsync(execution.Id));
        var data = JsonDocument.Parse(develop.Data!).RootElement;

        Assert.Equal((execution.Id + ":develop", 1), (data.GetProperty("key").GetString(), data.GetProperty("flowRound").GetInt32()));
        var config = data.GetProperty("runConfig").GetProperty("loop");

        Assert.Equal((1, 5, false), (config.GetProperty("round").GetInt32(), config.GetProperty("max").GetInt32(), config.GetProperty("decider").GetBoolean()));
        Assert.Equal([("develop", (int?)1), ("review", (int?)null)], execution.Steps.Select(step => (step.NodeId, step.Round)).Take(2));
        Assert.Equal(("develop", 1, 5, (string?)null), LoopOf(execution));
    }

    [Fact]
    public async Task A_save_that_sends_no_loops_keeps_each_loops_maximum_and_an_empty_list_sets_it_back_to_the_default()
    {
        var flow = await SaveFlowAsync("Loop keeps max", DevelopReview() with { Loops = [new FlowLoopInput("e2", 5)] });
        var kept = await ResaveAsync(flow.Id, "Loop keeps max", DevelopReview());
        var reset = await ResaveAsync(flow.Id, "Loop keeps max", DevelopReview() with { Loops = [] });

        Assert.Equal((5, 3), (Assert.Single(kept.Definition.Loops!).Max, Assert.Single(reset.Definition.Loops!).Max));
        Assert.Equal(["e2"], kept.Definition.Loops!.Select(loop => loop.ClosingEdge));
    }

    [Fact]
    public async Task A_done_loop_resumes_at_the_step_that_closes_it_so_a_rerun_naming_another_loop_step_is_refused()
    {
        var flow = await SaveFlowAsync("Loop rerun refused", DevelopReview());
        var execution = await RunAsync(flow.Id);
        var (_, review1) = await RoundOneAsync(execution.Id);

        await EndTaskAsync(review1.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        var refused = await RefusedAsync($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault, ["develop"]), 409);

        Assert.Contains("Step \"develop\" is part of a loop, and a done loop resumes at the step that closes it: re-run \"review\"", refused);
        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);
    }

    [Fact]
    public async Task Develop_and_review_settle_in_round_one_when_the_reviewer_hands_nothing_back()
    {
        var flow = await SaveFlowAsync("Loop round one", DevelopReview());
        var execution = await RunAsync(flow.Id);
        var develop = Assert.Single(await TasksOfAsync(execution.Id));

        await EndTaskAsync(develop.Id, ItemStatus.Done);

        var review = await HandOffAsync(execution.Id, develop, "review", Reviewing, 1);

        await AdvanceAsync(execution.Id);

        Assert.Equal(("running", "develop", 1, (string?)null), await StateAsync(execution.Id));

        await EndTaskAsync(review.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        var view = await ViewAsync(execution.Id);

        Assert.Equal(("done", "develop", 1, "exited"), await StateAsync(execution.Id));
        Assert.Equal([("develop", "done"), ("review", "done"), ("release", "skipped")], view.Steps.Select(step => (step.NodeId, step.Status)));
        Assert.Equal(("develop", 1, 3, "exited"), (view.Loops.Single().Entry, view.Loops.Single().Round, view.Loops.Single().Max, view.Loops.Single().StopReason));
    }

    [Fact]
    public async Task A_second_round_is_the_nodes_current_task_and_the_execution_waits_for_it()
    {
        var flow = await SaveFlowAsync("Loop round two", DevelopReview());
        var execution = await RunAsync(flow.Id);
        var (develop1, review1) = await RoundOneAsync(execution.Id);
        var develop2 = await HandOffAsync(execution.Id, review1, "develop", Developing, 2);

        await EndTaskAsync(review1.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        var view = await ViewAsync(execution.Id);

        Assert.Equal(("running", "develop", 2, (string?)null), await StateAsync(execution.Id));
        Assert.Equal([("develop", develop2.Id, "open", 2), ("review", review1.Id, "done", 1)], view.Steps.Take(2).Select(step => (step.NodeId, step.ItemId, step.Status, step.Round!.Value)));
        Assert.Equal(ItemStatus.Done, (await LoadTaskAsync(develop1.Id)).Status);
        Assert.Equal(execution.Id + ":develop:r2", KeyOf(develop2));

        await EndTaskAsync(develop2.Id, ItemStatus.Done);

        var review2 = await HandOffAsync(execution.Id, develop2, "review", Reviewing, 2);

        await EndTaskAsync(review2.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        Assert.Equal(("done", "develop", 2, "exited"), await StateAsync(execution.Id));
        Assert.Equal([review1.Id, review2.Id], (await NodeTasksAsync(execution.Id, "review")).Select(task => task.Id));
    }

    [Fact]
    public async Task Reaching_the_limit_ends_the_loop_with_the_stop_reason_and_the_deciding_agent_may_hand_on_to_the_step_after_it()
    {
        var flow = await SaveFlowAsync("Loop limit", DevelopReview() with { Loops = [new FlowLoopInput("e2", 2)] });
        var execution = await RunAsync(flow.Id);
        var (_, review1) = await RoundOneAsync(execution.Id);
        var develop2 = await HandOffAsync(execution.Id, review1, "develop", Developing, 2);

        await EndTaskAsync(review1.Id, ItemStatus.Done);
        await EndTaskAsync(develop2.Id, ItemStatus.Done);

        var review2 = await HandOffAsync(execution.Id, develop2, "review", Reviewing, 2);
        var release = await HandOffAsync(execution.Id, review2, "release", Releasing, null);

        await EndTaskAsync(review2.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        Assert.Equal(("running", "develop", 2, "limit-reached"), await StateAsync(execution.Id));

        await EndTaskAsync(release.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        var view = await ViewAsync(execution.Id);

        Assert.Equal(("done", "develop", 2, "limit-reached"), await StateAsync(execution.Id));
        Assert.Equal([("develop", "done"), ("review", "done"), ("release", "done")], view.Steps.Select(step => (step.NodeId, step.Status)));
        Assert.Null(view.Steps.Single(step => step.NodeId == "release").Round);
        Assert.Equal(execution.Id + ":release", KeyOf(release));
    }

    [Fact]
    public async Task Exiting_early_to_the_step_after_the_loop_ends_it_before_the_maximum_and_settles_when_that_step_is_done()
    {
        var flow = await SaveFlowAsync("Loop early exit", DevelopReview());
        var execution = await RunAsync(flow.Id);
        var (_, review1) = await RoundOneAsync(execution.Id);
        var release = await HandOffAsync(execution.Id, review1, "release", Releasing, null);

        await EndTaskAsync(review1.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        Assert.Equal(("running", "develop", 1, "exited"), await StateAsync(execution.Id));

        await EndTaskAsync(release.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        Assert.Equal(("done", "develop", 1, "exited"), await StateAsync(execution.Id));
    }

    [Fact]
    public async Task A_cancelled_task_in_a_later_round_fails_the_execution_and_no_stop_reason_is_given()
    {
        var flow = await SaveFlowAsync("Loop failed", DevelopReview());
        var execution = await RunAsync(flow.Id);
        var (_, review1) = await RoundOneAsync(execution.Id);
        var develop2 = await HandOffAsync(execution.Id, review1, "develop", Developing, 2);

        await EndTaskAsync(review1.Id, ItemStatus.Done);
        await SetStatusAsync(develop2.Id, ItemStatus.Cancelled);
        await AdvanceAsync(execution.Id);

        Assert.Equal(("failed", "develop", 2, (string?)null), await StateAsync(execution.Id));
        Assert.Contains(develop2.Id, (await LoadExecutionAsync(execution.Id)).Error);
    }

    [Fact]
    public async Task A_rerun_of_a_failed_execution_reopens_the_current_round_only_and_the_earlier_rounds_stay_done()
    {
        var flow = await SaveFlowAsync("Loop rerun", DevelopReview());
        var execution = await RunAsync(flow.Id);
        var (develop1, review1) = await RoundOneAsync(execution.Id);
        var develop2 = await HandOffAsync(execution.Id, review1, "develop", Developing, 2);

        await EndTaskAsync(review1.Id, ItemStatus.Done);
        await SetStatusAsync(develop2.Id, ItemStatus.Cancelled);
        await AdvanceAsync(execution.Id);

        var rerun = await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault));

        Assert.Equal("running", rerun.Status);
        Assert.Equal((ItemStatus.Open, ItemStatus.Done, ItemStatus.Done), ((await LoadTaskAsync(develop2.Id)).Status, (await LoadTaskAsync(develop1.Id)).Status, (await LoadTaskAsync(review1.Id)).Status));
        Assert.Equal(("develop", develop2.Id, "open", 2), (rerun.Steps[0].NodeId, rerun.Steps[0].ItemId, rerun.Steps[0].Status, rerun.Steps[0].Round!.Value));

        await EndTaskAsync(develop2.Id, ItemStatus.Done);

        var review2 = await HandOffAsync(execution.Id, develop2, "review", Reviewing, 2);

        await EndTaskAsync(review2.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        Assert.Equal(("done", "develop", 2, "exited"), await StateAsync(execution.Id));
    }

    [Fact]
    public async Task A_rerun_of_a_done_execution_reopens_the_named_steps_current_round()
    {
        var flow = await SaveFlowAsync("Loop rerun done", DevelopReview());
        var execution = await RunAsync(flow.Id);
        var (_, review1) = await RoundOneAsync(execution.Id);

        await EndTaskAsync(review1.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);

        var rerun = await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault, ["review"]));

        Assert.Equal(("running", ItemStatus.Open, "develop", 1, (string?)null), (rerun.Status, (await LoadTaskAsync(review1.Id)).Status, rerun.Loops.Single().Entry, rerun.Loops.Single().Round, rerun.Loops.Single().StopReason));
    }

    [Fact]
    public async Task Starting_an_execution_with_a_loop_over_begins_again_at_round_one_and_ends_the_old_rounds()
    {
        var flow = await SaveFlowAsync("Loop start over", DevelopReview());
        var execution = await RunAsync(flow.Id);
        var (_, review1) = await RoundOneAsync(execution.Id);
        var develop2 = await HandOffAsync(execution.Id, review1, "develop", Developing, 2);

        await EndTaskAsync(review1.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        var started = await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));
        var fresh = Assert.Single(await TasksOfAsync(started.Id));

        Assert.NotEqual(execution.Id, started.Id);
        Assert.Equal((started.Id + ":develop", 1, execution.Id), (KeyOf(fresh), JsonDocument.Parse(fresh.Data!).RootElement.GetProperty("flowRound").GetInt32(), started.StartedOverFrom));
        Assert.Equal(("develop", 1, 3, (string?)null), (started.Loops.Single().Entry, started.Loops.Single().Round, started.Loops.Single().Max, started.Loops.Single().StopReason));
        Assert.Equal(("cancelled", ItemStatus.Cancelled), ((await LoadExecutionAsync(execution.Id)).Status, (await LoadTaskAsync(develop2.Id)).Status));
    }

    [Fact]
    public async Task A_definition_with_a_required_call_back_or_overlapping_loops_is_refused_on_save_with_the_nodes_named()
    {
        var twoWaysIn = new FlowDefinitionInput([Node("plan", Developing), Node("develop", Developing), Node("review", Reviewing)], [Edge("e1", "plan", "develop"), Edge("e0", "develop", "review", "optional"), Edge("e2", "review", "develop")]);
        var allRequired = new FlowDefinitionInput([Node("develop", Developing), Node("review", Reviewing)], [Edge("e1", "develop", "review"), Edge("e2", "review", "develop")]);
        var overlapping = new FlowDefinitionInput(
            [Node("plan", Developing), Node("develop", Developing), Node("review", Reviewing), Node("release", Releasing)],
            [Edge("e1", "plan", "develop"), Edge("e2", "develop", "review"), Edge("e3", "review", "develop", "optional"), Edge("e4", "review", "release"), Edge("e5", "release", "develop", "optional")]);

        Assert.Contains("Required edges form a cycle through", await RefusedSaveAsync("Loop required", allRequired));
        Assert.Contains("has more than one way in (\"develop\", \"review\")", await RefusedSaveAsync("Loop two ways in", twoWaysIn));
        Assert.Contains("Nodes \"develop\", \"review\", \"release\" form cycles that overlap or nest", await RefusedSaveAsync("Loop overlap", overlapping));
        Assert.Contains("the maximum rounds (passes through the loop in total) is a whole number from 1 to 20 (got 25)", await RefusedSaveAsync("Loop max", DevelopReview() with { Loops = [new FlowLoopInput("e2", 25)] }));
    }

    // develop → review (required); review → develop (optional, goes another round); review → release (optional, after the loop).
    private static FlowDefinitionInput DevelopReview()
    {
        return new FlowDefinitionInput(
            [Node("develop", Developing), Node("review", Reviewing), Node("release", Releasing)],
            [Edge("e1", "develop", "review"), Edge("e2", "review", "develop", "optional"), Edge("e3", "review", "release", "optional")]);
    }

    private static FlowNodeInput Node(string id, string kind) => new(id, "agent", Builder, kind, "{kind} for {flow}", 1, new FlowPosition(320, 80));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind = "required") => new(id, from, to, kind);

    private static string? KeyOf(LocalItem task) => JsonDocument.Parse(task.Data!).RootElement.GetProperty("key").GetString();

    private static (string Entry, int Round, int Max, string? StopReason) LoopOf(FlowExecutionView view)
    {
        var loop = view.Loops.Single();

        return (loop.Entry, loop.Round, loop.Max, loop.StopReason);
    }

    // The execution's status and its loop's entry, round and stop reason, read as the API view shows them.
    private async Task<(string Status, string Entry, int Round, string? StopReason)> StateAsync(string executionId)
    {
        var view = await ViewAsync(executionId);
        var loop = view.Loops.Single();

        return (view.Status, loop.Entry, loop.Round, loop.StopReason);
    }

    private async Task<FlowExecutionView> ViewAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();
        var row = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().SingleAsync(execution => execution.Id == executionId);

        return await scope.ServiceProvider.GetRequiredService<FlowExecutions>().ViewAsync(row, CancellationToken.None);
    }

    // Develop's round-one task ended and review's round-one task made by its hand-off (open).
    private async Task<(LocalItem Develop, LocalItem Review)> RoundOneAsync(string executionId)
    {
        var develop = Assert.Single(await TasksOfAsync(executionId));

        await EndTaskAsync(develop.Id, ItemStatus.Done);

        return (develop, await HandOffAsync(executionId, develop, "review", Reviewing, 1));
    }

    // What an agent's hand-off writes for the node it calls (packages/agents commitCreatedTasks): the node's own task for the round,
    // keyed (round 1 plain, later rounds ":r<n>") and marked, waiting for the sender. `round` is null for a node outside the loop.
    private async Task<LocalItem> HandOffAsync(string executionId, LocalItem from, string nodeId, string kind, int? round)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var data = new Dictionary<string, object?> { ["flowExecutionId"] = executionId, ["flowNodeId"] = nodeId, ["key"] = FlowTaskData.KeyOf(executionId, nodeId, round ?? 1), ["dependsOn"] = new[] { from.Id }, ["goal"] = "Continue" };

        if (round is not null)
            data["flowRound"] = round;

        var task = new LocalItem { Id = $"XT-{from.Id}-{Guid.NewGuid():N}"[..24], Kind = kind, PbiId = from.PbiId, Vault = PowerLoomHost.Vault, ParentId = from.Id, Title = $"Hand-off to {nodeId}", Status = ItemStatus.Open, Assignee = $"agent:{Builder}", Data = JsonSerializer.Serialize(data), HeldBy = "[]" };

        db.LocalItems.Add(task);
        await db.SaveChangesAsync();

        return task;
    }

    private async Task<List<LocalItem>> NodeTasksAsync(string executionId, string nodeId)
    {
        return (await TasksOfAsync(executionId)).Where(task => FlowTaskData.NodeIdOf(task.Data) == nodeId).ToList();
    }

    private async Task<SavedFlow> SaveFlowAsync(string name, FlowDefinitionInput definition)
    {
        return (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, definition), "/api/flows").Receive<SavedFlow>())!;
    }

    private async Task<string> RefusedSaveAsync(string name, FlowDefinitionInput definition)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new FlowInput(null, PowerLoomHost.Vault, name, definition)).ToUrl("/api/flows");
            scenario.StatusCodeShouldBe(400);
        });

        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString() ?? "";
    }

    private async Task<SavedFlow> ResaveAsync(string id, string name, FlowDefinitionInput definition)
    {
        return (await host.Host.PutJson(new FlowInput(id, PowerLoomHost.Vault, name, definition), "/api/flows").Receive<SavedFlow>())!;
    }

    private async Task<string> RefusedAsync(string url, object body, int status)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(body).ToUrl(url);
            scenario.StatusCodeShouldBe(status);
        });

        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString() ?? "";
    }

    private async Task<FlowExecutionView> RunAsync(string flowId)
    {
        return await PostAsync<FlowExecutionView>($"/api/flows/{flowId}/run", new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("pbi", AdoId, null)));
    }

    private async Task<T> PostAsync<T>(string url, object body)
    {
        return (await host.Host.PostJson(body, url).Receive<T>())!;
    }

    private async Task AdvanceAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<FlowAdvancer>().AdvanceAsync(executionId, CancellationToken.None);
    }

    // What the runner does at the end of a run: a run row with its outcome, and the task's status.
    private async Task EndTaskAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.AgentRuns.Add(new AgentRun { PbiId = AdoId, ItemId = taskId, Stage = Builder, Outcome = RunOutcome.Success, EndedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        await db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task SetStatusAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task<List<LocalItem>> TasksOfAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await FlowExecutionTasks.LoadAllAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), executionId, CancellationToken.None);
    }

    private async Task<FlowExecution> LoadExecutionAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().SingleAsync(row => row.Id == id);
    }

    private async Task<LocalItem> LoadTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }
}
