using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Agents.AgentRun;
using PowerLoom.Features.Agents.Completed.Models;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Flows;

// PowerLoom Flow phase 2: the engine that turns an execution into tasks (FlowAdvancer). The planner is the one enabled
// agent, with a task type of its own, so the dispatcher claims its flow task and the run saga carries the callback; the
// other agents are disabled, so their tasks stay open for the engine's own checks.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowEngineTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Planner = "flow-engine-planner";
    private const string Builder = "flow-engine-builder";
    private const string Refiner = "flow-engine-refiner";
    private const string Planning = "flow-planning";
    private const string Building = "flow-building";
    private const string Reviewing = "flow-review";
    private const string Implementing = "implement";
    private const int AdoId = 70411;
    private const string TargetTask = "FT-70411-001";
    private const string OpenRefinement = "RT-70411-001";
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    private readonly FlowTestAdo _ado = new();

    public Task InitializeAsync() => SeedAsync();

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id IN ({Planner}, {Builder}, {Refiner})");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task A_run_creates_the_first_task_pinned_to_its_agent_and_the_runner_callback_creates_the_next_one_with_a_hand_off()
    {
        var flow = await SaveFlowAsync("Engine flow", Linear(Planner));
        var (execution, run) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));
        var data = JsonDocument.Parse(plan.Data!).RootElement;

        // The first node's task: pinned, marked, numbered on the PBI; the dispatcher claimed it right away.
        Assert.Equal(("running", 1), (execution.Status, execution.FlowVersion));
        Assert.StartsWith($"XT-{AdoId}-", plan.Id);
        Assert.Equal(($"agent:{Planner}", Planning, AdoId, (string?)null, $"Plan PBI-{AdoId}"), (plan.Assignee, plan.Kind, plan.PbiId, plan.ParentId, plan.Title));
        Assert.Equal((execution.Id, "plan", flow.Id, 1, $"{execution.Id}:plan", $"Plan PBI-{AdoId}", 0, "flow"), (Text(data, "flowExecutionId"), Text(data, "flowNodeId"), Text(data, "flowId"), data.GetProperty("flowVersion").GetInt32(), Text(data, "key"), Text(data, "goal"), data.GetProperty("depth").GetInt32(), Text(data, "createdBy")));
        Assert.Empty(data.GetProperty("dependsOn").EnumerateArray());
        Assert.Null(plan.CreatedByRun);
        Assert.Contains(run.Executed.MessagesOf<DispatchAgent>(), message => message.AgentId == Planner);
        Assert.Contains(host.Host.Services.GetRequiredService<Probes.FakeRunnerClient>().Requests, request => request.TaskId == plan.Id);
        // The run's answer lists the steps (the dispatch races the answer, so the task's status is read afterwards).
        Assert.Equal([("plan", plan.Id), ("build", null), ("review", null)], execution.Steps.Select(step => (step.NodeId, step.ItemId)));
        Assert.Equal([("plan", plan.Id, "in-progress", 0, Planner, Planning), ("build", null, "pending", 0, Builder, Building), ("review", null, "pending", 0, Builder, Reviewing)], Shaped(await StepsAsync(execution.Id)));

        // The runner ends the task and calls back: the saga's hook creates the next node's task with the hand-off.
        var runId = await EndTaskAsync(plan.Id, ItemStatus.Done, Planner);
        var completed = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CompletedRunRequest(runId, RunOutcome.Success, null)).ToUrl($"/api/agent-runs/{plan.Id}/completed");
            scenario.StatusCodeShouldBe(202);
        }));
        var build = Assert.Single(await TasksOfAsync(execution.Id), task => task.Id != plan.Id);
        var handoff = Assert.Single(await HandoffsIntoAsync(build.Id));

        Assert.Single(completed.Executed.MessagesOf<AgentRunCompleted>());
        Assert.Contains(completed.Executed.MessagesOf<DispatchAgent>(), message => message.AgentId == Builder);
        Assert.Equal(($"agent:{Builder}", Building, ItemStatus.Open, $"{Building} for Engine flow"), (build.Assignee, build.Kind, build.Status, build.Title));
        Assert.Equal([plan.Id], JsonDocument.Parse(build.Data!).RootElement.GetProperty("dependsOn").EnumerateArray().Select(value => value.GetString()));
        Assert.Equal((plan.Id, Planner, runId, "agent", "continue", "none", "open"), (handoff.FromTaskId, handoff.FromAgent, handoff.FromRunId, handoff.ToKind, handoff.Intent, handoff.Gate, handoff.Status));
        Assert.Equal($"Engine flow → {Building} for Engine flow: continue with the result of Plan PBI-{AdoId}", handoff.Body);
        // jsonb orders keys by length, then name.
        Assert.Equal($$"""{"items": ["{{plan.Id}}"], "notes": [], "results": ["RUN-{{runId}}"]}""", handoff.Refs);
        Assert.Equal([("plan", plan.Id, "done", 1, Planner, Planning), ("build", build.Id, "open", 0, Builder, Building), ("review", null, "pending", 0, Builder, Reviewing)], Shaped(await StepsAsync(execution.Id)));

        // The last required node done: the execution is done; the optional-only review was never created (skipped).
        await EndTaskAsync(build.Id, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        var finished = await LoadExecutionAsync(execution.Id);

        Assert.Equal(("done", (string?)null), (finished.Status, finished.Error));
        Assert.NotNull(finished.FinishedAt);
        Assert.Equal([("plan", plan.Id, "done", 1, Planner, Planning), ("build", build.Id, "done", 1, Builder, Building), ("review", null, "skipped", 0, Builder, Reviewing)], Shaped(await StepsAsync(execution.Id)));
        Assert.Equal(2, (await TasksOfAsync(execution.Id)).Count);
    }

    [Fact]
    public async Task Fan_in_waits_for_both_required_predecessors_and_advancing_twice_creates_nothing_twice()
    {
        await SeedTaskAsync(TargetTask, "Write the report", "Describe the report", "The report exists");

        var flow = await SaveFlowAsync("Fan in", FanIn());
        var (execution, _) = await RunAsync(flow.Id, TaskTarget(TargetTask));
        var started = await TasksOfAsync(execution.Id);
        var a = Assert.Single(started, task => NodeOf(task) == "a");
        var b = Assert.Single(started, task => NodeOf(task) == "b");
        var targetHandoff = Assert.Single(await HandoffsIntoAsync(b.Id));

        // A flow run for a task: the target is the first start node's task; the other start node's task is its child on
        // the target's PBI, and a hand-off from the target carries the description and acceptance criteria.
        Assert.Equal(2, started.Count);
        Assert.Equal((TargetTask, "Write the report", (string?)null, ItemStatus.Open), (a.Id, a.Title, a.ParentId, a.Status));
        Assert.Equal((TargetTask, AdoId, ItemStatus.Open, $"{Building} for Fan in"), (b.ParentId, b.PbiId, b.Status, b.Title));
        Assert.Equal((TargetTask, Builder, (long?)null, "agent", "continue", "none", "open"), (targetHandoff.FromTaskId, targetHandoff.FromAgent, targetHandoff.FromRunId, targetHandoff.ToKind, targetHandoff.Intent, targetHandoff.Gate, targetHandoff.Status));
        Assert.Equal($"Fan in → {Building} for Fan in: continue with the task Write the report\n\nDescribe the report\n\nAcceptance criteria: The report exists", targetHandoff.Body);
        Assert.Equal($$"""{"items": ["{{TargetTask}}"], "notes": [], "results": []}""", targetHandoff.Refs);

        await EndTaskAsync(a.Id, ItemStatus.Done, Builder);
        await Task.WhenAll(AdvanceAsync(execution.Id), AdvanceAsync(execution.Id));

        Assert.Equal(2, (await TasksOfAsync(execution.Id)).Count);

        await EndTaskAsync(b.Id, ItemStatus.Done, Builder);
        await Task.WhenAll(AdvanceAsync(execution.Id), AdvanceAsync(execution.Id));

        var c = Assert.Single(await TasksOfAsync(execution.Id), task => NodeOf(task) == "c");
        var handoffs = await HandoffsIntoAsync(c.Id);

        Assert.Equal(3, (await TasksOfAsync(execution.Id)).Count);
        Assert.Equal([a.Id, b.Id], JsonDocument.Parse(c.Data!).RootElement.GetProperty("dependsOn").EnumerateArray().Select(value => value.GetString()));
        Assert.Equal([a.Id, b.Id], handoffs.Select(handoff => handoff.FromTaskId).Order());
        Assert.Equal("running", (await LoadExecutionAsync(execution.Id)).Status);

        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_cancelled_predecessor_fails_the_execution_and_a_cancel_cancels_the_waiting_tasks()
    {
        var flow = await SaveFlowAsync("Cancel me", Linear(Builder));
        var (failing, _) = await RunAsync(flow.Id, PbiTarget());
        var (cancelling, _) = await RunAsync(flow.Id, PbiTarget());
        var first = Assert.Single(await TasksOfAsync(failing.Id));

        // A person cancels the first node's task: the close endpoint's hook fails the execution; nothing follows.
        await host.Host.PostJson(new CloseRequest(AdoId, CloseDecision.Cancel, null, false), $"/api/items/{first.Id}/close").Receive<ClosedItem>();

        var failed = await LoadExecutionAsync(failing.Id);

        Assert.Equal("failed", failed.Status);
        Assert.Equal($"Step \"Plan PBI-{AdoId}\" ({first.Id}) was cancelled.", failed.Error);
        Assert.NotNull(failed.FinishedAt);
        Assert.Single(await TasksOfAsync(failing.Id));
        Assert.Equal([("plan", first.Id, "cancelled", 0, Builder, Planning), ("build", null, "skipped", 0, Builder, Building), ("review", null, "skipped", 0, Builder, Reviewing)], Shaped(await StepsAsync(failing.Id)));

        // The user cancels the other execution: its waiting agent task is cancelled as a person would.
        var waiting = Assert.Single(await TasksOfAsync(cancelling.Id));
        var cancelled = await host.Host.PostJson(new { }, $"/api/flow-executions/{cancelling.Id}/cancel").Receive<FlowExecutionView>();
        var task = await LoadTaskAsync(waiting.Id);

        Assert.Equal("cancelled", cancelled!.Status);
        Assert.Equal([("plan", waiting.Id, "cancelled", 0, Builder, Planning), ("build", null, "skipped", 0, Builder, Building), ("review", null, "skipped", 0, Builder, Reviewing)], Shaped(cancelled.Steps));
        Assert.Equal(ItemStatus.Cancelled, task.Status);
        Assert.NotNull(task.ClosedAt);
        Assert.Equal("human", await LastStatusActorAsync(waiting.Id));
        // Nothing happens to a finished execution: an advance leaves it alone.
        Assert.Equal("cancelled", (await AdvanceAsync(cancelling.Id)).Status);
    }

    [Fact]
    public async Task One_per_PBI_does_not_block_a_flow_refinement_task()
    {
        var flow = await SaveFlowAsync("Refine again", new FlowDefinitionInput([Trigger(), Agent("refine", Refiner, ItemKinds.Refinement, "Refine {pbi} again")], [Edge("e1", "trigger", "refine")]));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var refinement = Assert.Single(await TasksOfAsync(execution.Id));

        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(OpenRefinement)).Status);
        Assert.StartsWith($"RT-{AdoId}-", refinement.Id);
        Assert.NotEqual(OpenRefinement, refinement.Id);
        Assert.Equal(($"agent:{Refiner}", ItemKinds.Refinement, $"Refine PBI-{AdoId} again"), (refinement.Assignee, refinement.Kind, refinement.Title));

        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task The_ticker_lists_every_running_execution_and_its_message_advances_one_the_runner_closed_itself()
    {
        var flow = await SaveFlowAsync("Ticked", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));
        var entries = await CronEntriesAsync();

        Assert.Contains(entries, entry => entry.Key == $"flow:{execution.Id}" && entry.Cron == FlowCronSource.Cron && entry.Message is AdvanceFlowExecution advance && advance.ExecutionId == execution.Id);

        // The runner closed the task straight in the database (no callback reached a hook): the tick's advance finds it.
        await EndTaskAsync(plan.Id, ItemStatus.Done, Builder);

        using (var scope = host.Host.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<IMessageBus>().InvokeAsync(new AdvanceFlowExecution(execution.Id));

        var build = Assert.Single(await TasksOfAsync(execution.Id), task => NodeOf(task) == "build");

        Assert.Equal(ItemStatus.Open, build.Status);

        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();

        Assert.DoesNotContain(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");
    }

    [Fact]
    public async Task A_deleted_node_task_fails_the_execution_and_the_next_tick_leaves_it_alone()
    {
        var flow = await SaveFlowAsync("Delete me", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await SetStatusAsync(plan.Id, ItemStatus.Deleted);

        var advanced = await AdvanceAsync(execution.Id);
        var failed = await LoadExecutionAsync(execution.Id);

        Assert.Equal("failed", advanced.Status);
        Assert.Empty(advanced.CreatedTaskIds);
        Assert.Equal($"""Step "Plan PBI-{AdoId}" ({plan.Id}) was deleted.""", failed.Error);
        Assert.NotNull(failed.FinishedAt);
        Assert.Equal([("plan", plan.Id, "deleted", 0, Builder, Planning), ("build", null, "skipped", 0, Builder, Building), ("review", null, "skipped", 0, Builder, Reviewing)], Shaped(await StepsAsync(execution.Id)));
        Assert.Equal("failed", (await AdvanceAsync(execution.Id)).Status);
        Assert.Empty(await TasksOfAsync(execution.Id));
    }

    [Fact]
    public async Task A_task_target_becomes_the_first_agents_task_keeps_its_data_and_closes_like_any_node_task()
    {
        const string target = "FT-70411-101";

        await SeedTaskAsync(target, "Write the report", "Describe the report", "The report exists");

        var flow = await SaveFlowAsync("Task first", Linear(Planner));
        var (execution, run) = await RunAsync(flow.Id, TaskTarget(target));
        var task = Assert.Single(await TasksOfAsync(execution.Id));
        var data = JsonDocument.Parse(task.Data!).RootElement;

        // The flow decides the agent and the kind; title, description and the rest of the data stay the task's own.
        Assert.Equal(("task", target, (int?)null), (execution.TargetKind, execution.ItemId, execution.PbiId));
        Assert.Equal((target, $"agent:{Planner}", Planning, "Write the report", "Describe the report", AdoId), (task.Id, task.Assignee, task.Kind, task.Title, task.Body, task.PbiId));
        Assert.Equal((execution.Id, "plan", flow.Id, 1, $"{execution.Id}:plan"), (Text(data, "flowExecutionId"), Text(data, "flowNodeId"), Text(data, "flowId"), data.GetProperty("flowVersion").GetInt32(), Text(data, "key")));
        Assert.Equal(("The report exists", "user"), (Text(data, "doneWhen"), Text(data, "createdBy")));
        Assert.Contains(run.Executed.MessagesOf<DispatchAgent>(), message => message.AgentId == Planner);
        Assert.Contains(host.Host.Services.GetRequiredService<Probes.FakeRunnerClient>().Requests, request => request.TaskId == target);
        Assert.Equal([("plan", target), ("build", null), ("review", null)], execution.Steps.Select(step => (step.NodeId, step.ItemId)));

        // It closes as any node task does: the next node follows, and the last one finishes the execution.
        var runId = await EndTaskAsync(target, ItemStatus.Done, Planner);

        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CompletedRunRequest(runId, RunOutcome.Success, null)).ToUrl($"/api/agent-runs/{target}/completed");
            scenario.StatusCodeShouldBe(202);
        }));

        var build = Assert.Single(await TasksOfAsync(execution.Id), item => item.Id != target);

        Assert.Equal([target], JsonDocument.Parse(build.Data!).RootElement.GetProperty("dependsOn").EnumerateArray().Select(value => value.GetString()));

        await EndTaskAsync(build.Id, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);
    }

    [Fact]
    public async Task A_later_nodes_task_carries_the_repos_of_the_target_task()
    {
        const string target = "FT-70411-201";

        await SeedTaskAsync(target, pbiId: null, repos: ["flowdev-sample"]);

        var later = await LaterTaskOfAsync(await SaveFlowAsync("Repos on", Linear(Builder)), TaskTarget(target));

        Assert.Equal(["flowdev-sample"], ReposOf(later));
    }

    [Fact]
    public async Task A_later_nodes_task_has_no_repos_when_the_target_task_has_none()
    {
        const string target = "FT-70411-202";

        await SeedTaskAsync(target, pbiId: null);

        var later = await LaterTaskOfAsync(await SaveFlowAsync("Repos off", Linear(Builder)), TaskTarget(target));

        Assert.False(JsonDocument.Parse(later.Data!).RootElement.TryGetProperty("repos", out _));
    }

    [Fact]
    public async Task The_tasks_of_a_PBI_execution_get_no_repos()
    {
        var later = await LaterTaskOfAsync(await SaveFlowAsync("Repos PBI", Linear(Builder)), PbiTarget());

        Assert.False(JsonDocument.Parse(later.Data!).RootElement.TryGetProperty("repos", out _));
    }

    [Fact]
    public async Task A_task_that_cannot_be_taken_is_refused_and_leaves_no_execution_behind()
    {
        await SeedTaskAsync("FT-70411-102", status: ItemStatus.InProgress);
        await SeedTaskAsync("FT-70411-103", assignee: "human");
        await SeedTaskAsync("FT-70411-104");

        var flow = await SaveFlowAsync("Take it", Linear(Builder));

        Assert.Contains("isn't open (it is in-progress)", await RefusedAsync(flow.Id, TaskTarget("FT-70411-102"), 409));
        Assert.Contains("is assigned to human, not to an agent", await RefusedAsync(flow.Id, TaskTarget("FT-70411-103"), 409));
        Assert.Equal(0, await ExecutionCountAsync(flow.Id));

        var (taken, _) = await RunAsync(flow.Id, TaskTarget("FT-70411-104"));

        Assert.Contains($"is already in flow execution {taken.Id}", await RefusedAsync(flow.Id, TaskTarget("FT-70411-104"), 409));
        Assert.Equal(1, await ExecutionCountAsync(flow.Id));

        await host.Host.PostJson(new { }, $"/api/flow-executions/{taken.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_new_task_target_creates_the_task_for_the_first_agent_with_the_markers()
    {
        var flow = await SaveFlowAsync("From scratch", Linear(Builder));

        Assert.Contains("Title: 1 to 120 characters required", await RefusedAsync(flow.Id, NewTaskTarget(" ", "Describe the report", "The report exists"), 400));
        Assert.Equal(0, await ExecutionCountAsync(flow.Id));

        var (execution, _) = await RunAsync(flow.Id, NewTaskTarget("Write the report", "Describe the report", "The report exists"));
        var task = Assert.Single(await TasksOfAsync(execution.Id));
        var data = JsonDocument.Parse(task.Data!).RootElement;

        Assert.Equal(("task", task.Id, (int?)null), (execution.TargetKind, execution.ItemId, execution.PbiId));
        Assert.StartsWith("XT-", task.Id);
        Assert.Equal(($"agent:{Builder}", Planning, (int?)null, PowerLoomHost.Vault, "Write the report", "Describe the report"), (task.Assignee, task.Kind, task.PbiId, task.Vault, task.Title, task.Body));
        Assert.Equal((execution.Id, "plan", $"{execution.Id}:plan", "The report exists", "user"), (Text(data, "flowExecutionId"), Text(data, "flowNodeId"), Text(data, "key"), Text(data, "doneWhen"), Text(data, "createdBy")));
        Assert.Equal([("plan", task.Id, "open", 0, Builder, Planning), ("build", null, "pending", 0, Builder, Building), ("review", null, "pending", 0, Builder, Reviewing)], Shaped(await StepsAsync(execution.Id)));

        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // The Run dialog's repo picker: the new task carries the catalogue names, so implementation can find the repo.
    [Fact]
    public async Task A_new_task_target_carries_the_repos_it_names_and_refuses_one_that_is_not_enabled()
    {
        const string repoName = "Engine Repo";

        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.Repos.Add(new Repo { Id = "r-engine-flow", AdoProject = "Proj", Name = repoName, RemoteUrl = "https://x", Vault = PowerLoomHost.Vault });
            await db.SaveChangesAsync();
        }

        try
        {
            var flow = await SaveFlowAsync("Repo picked", Linear(Builder));

            Assert.Contains("Not among the vault's enabled repositories: Nope.", await RefusedAsync(flow.Id, NewTaskTarget("Write the report", "Describe the report", "The report exists", ["Nope"]), 400));
            Assert.Equal(0, await ExecutionCountAsync(flow.Id));

            var (execution, _) = await RunAsync(flow.Id, NewTaskTarget("Write the report", "Describe the report", "The report exists", [repoName]));
            var task = Assert.Single(await TasksOfAsync(execution.Id));

            Assert.Equal([repoName], JsonDocument.Parse(task.Data!).RootElement.GetProperty("repos").EnumerateArray().Select(repo => repo.GetString()));

            await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
        }
        finally
        {
            using var scope = host.Host.Services.CreateScope();

            await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Repos.Where(repo => repo.Id == "r-engine-flow").ExecuteDeleteAsync();
        }
    }

    [Fact]
    public async Task A_run_without_a_PBI_is_accepted_for_a_planning_node_for_a_task_and_a_new_task()
    {
        await SeedTaskAsync("FT-70411-105", pbiId: null);

        var definition = new FlowDefinitionInput([Trigger(), Agent("plan", Refiner, ItemKinds.Planning, "Plan {target}")], [Edge("e1", "trigger", "plan")]);
        var flow = await SaveFlowAsync("Plans a task", definition);

        var (forTask, _) = await RunAsync(flow.Id, TaskTarget("FT-70411-105"));
        var (forNewTask, _) = await RunAsync(flow.Id, NewTaskTarget("Write the report", "Describe the report", "The report exists"));
        var claimed = Assert.Single(await TasksOfAsync(forTask.Id));
        var created = Assert.Single(await TasksOfAsync(forNewTask.Id));

        Assert.Equal(("running", "FT-70411-105", ItemKinds.Planning, (int?)null), (forTask.Status, claimed.Id, claimed.Kind, claimed.PbiId));
        Assert.Equal(("running", ItemKinds.Planning, (int?)null), (forNewTask.Status, created.Kind, created.PbiId));
        Assert.Matches("^DT-[0-9]+$", created.Id);

        await host.Host.PostJson(new { }, $"/api/flow-executions/{forTask.Id}/cancel").Receive<FlowExecutionView>();
        await host.Host.PostJson(new { }, $"/api/flow-executions/{forNewTask.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_run_without_a_PBI_is_accepted_for_refinement_and_test_nodes()
    {
        await SeedTaskAsync("FT-70411-107", pbiId: null);

        var definition = new FlowDefinitionInput([Trigger(), Agent("refine", Refiner, ItemKinds.Refinement, "Refine {target}"), Agent("check", Refiner, ItemKinds.Test, "Test {target}")], [Edge("e1", "trigger", "refine"), Edge("e2", "refine", "check")]);
        var flow = await SaveFlowAsync("Refine and test a task", definition);

        var (execution, _) = await RunAsync(flow.Id, TaskTarget("FT-70411-107"));
        var refinement = Assert.Single(await TasksOfAsync(execution.Id));

        Assert.Equal("running", execution.Status);
        Assert.Equal(("FT-70411-107", $"agent:{Refiner}", ItemKinds.Refinement, (int?)null), (refinement.Id, refinement.Assignee, refinement.Kind, refinement.PbiId));

        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // The run config the flow sets on each node's task (PowerLoom Flow, I2): approval (the node's own, else the flow's, else
    // ask), the kinds its optional edges reach, and whether a required edge leaves it (the engine creates what follows).
    [Fact]
    public async Task Each_node_task_carries_the_run_config_the_flow_sets_for_it()
    {
        var flow = await SaveFlowAsync("Run config", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await EndTaskAsync(plan.Id, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        var build = Assert.Single(await TasksOfAsync(execution.Id), task => task.Id != plan.Id);

        Assert.Equal(("ask", "", "flow"), RunConfigOf(plan));
        // A node may create the kinds its optional edges reach and hand work back to the kinds of the steps before it.
        Assert.Equal(("ask", $"{Reviewing},{Planning}", "agent"), RunConfigOf(build));

        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task Approval_is_the_flows_mode_unless_the_node_sets_its_own()
    {
        var automatic = Linear(Builder) with { Approval = "auto", Nodes = [Trigger(), Agent("plan", Builder, Planning, "Plan {target}"), Agent("build", Builder, Building) with { Approval = "ask" }, Agent("review", Builder, Reviewing)] };
        var flow = await SaveFlowAsync("Run config auto", automatic);
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await EndTaskAsync(plan.Id, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        var build = Assert.Single(await TasksOfAsync(execution.Id), task => task.Id != plan.Id);

        Assert.Equal("auto", RunConfigOf(plan).Item1);
        Assert.Equal("ask", RunConfigOf(build).Item1);

        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // The predecessor's approval decides whether a review exists; the next task waits behind every one it handed off, whatever
    // the next node's own mode. Under auto upstream there is none, so nothing waits.
    [Fact]
    public async Task The_next_task_depends_on_the_review_the_predecessor_handed_off_whatever_its_own_mode_and_waits_for_none_that_was_not_made()
    {
        var bothAsk = await SaveFlowAsync("Run config ask", Linear(Builder));
        var implementerAuto = await SaveFlowAsync("Run config ask then auto", WithBuildMode(Linear(Builder), null, "auto"));
        var plannerAuto = await SaveFlowAsync("Run config auto then ask", WithBuildMode(Linear(Builder), "auto", "ask"));
        var (askExecution, _) = await RunAsync(bothAsk.Id, PbiTarget());
        var (mixedExecution, _) = await RunAsync(implementerAuto.Id, PbiTarget());
        var (autoExecution, _) = await RunAsync(plannerAuto.Id, PbiTarget());
        var askPlan = Assert.Single(await TasksOfAsync(askExecution.Id));
        var mixedPlan = Assert.Single(await TasksOfAsync(mixedExecution.Id));
        var autoPlan = Assert.Single(await TasksOfAsync(autoExecution.Id));

        var rejected = await SeedReviewAsync(askPlan, ItemStatus.Done);
        var latest = await SeedReviewAsync(askPlan, ItemStatus.Open);
        var mixed = await SeedReviewAsync(mixedPlan, ItemStatus.Open);

        foreach (var plan in new[] { askPlan, mixedPlan, autoPlan })
            await EndTaskAsync(plan.Id, ItemStatus.Done, Builder);

        foreach (var execution in new[] { askExecution, mixedExecution, autoExecution })
            await AdvanceAsync(execution.Id);

        var askBuild = Assert.Single(await TasksOfAsync(askExecution.Id), task => NodeOf(task) == "build" && task.Id != rejected && task.Id != latest);
        var mixedBuild = Assert.Single(await TasksOfAsync(mixedExecution.Id), task => NodeOf(task) == "build" && task.Id != mixed);
        var autoBuild = Assert.Single(await TasksOfAsync(autoExecution.Id), task => NodeOf(task) == "build");

        Assert.Equal([askPlan.Id, latest], DependenciesOf(askBuild));
        Assert.Equal([mixedPlan.Id, mixed], DependenciesOf(mixedBuild));
        Assert.Equal([autoPlan.Id], DependenciesOf(autoBuild));

        foreach (var execution in new[] { askExecution, mixedExecution, autoExecution })
            await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // An implementation node reads the review itself: a review that asked for changes releases its task, so the agent hands
    // the changes back to planning (HandoffGates); another kind's task stays refused.
    [Fact]
    public async Task An_implementation_task_of_the_flow_reads_its_review_so_changes_requested_reach_the_agent()
    {
        const string changes = "### 1. Review the plan and decide\n\nchanges: archive after 30 days\n\n### 2. Check the facts and assumptions it rests on\n\nok";

        var implementing = new FlowDefinitionInput([Trigger(), Agent("plan", Builder, Planning, "Plan {target}"), Agent("build", Builder, Implementing, "Build {target}")], [Edge("e1", "trigger", "plan"), Edge("e2", "plan", "build")]);
        var flow = await SaveFlowAsync("Run config implement", implementing);
        var other = await SaveFlowAsync("Run config other kind", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var (otherExecution, _) = await RunAsync(other.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));
        var otherPlan = Assert.Single(await TasksOfAsync(otherExecution.Id));
        var review = await SeedReviewAsync(plan, ItemStatus.Open);
        var otherReview = await SeedReviewAsync(otherPlan, ItemStatus.Open);

        await EndTaskAsync(plan.Id, ItemStatus.Done, Builder);
        await EndTaskAsync(otherPlan.Id, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);
        await AdvanceAsync(otherExecution.Id);

        var build = Assert.Single(await TasksOfAsync(execution.Id), task => NodeOf(task) == "build");
        var otherBuild = Assert.Single(await TasksOfAsync(otherExecution.Id), task => NodeOf(task) == "build");

        await CloseAsync(review, ItemStatus.Done, changes);
        await CloseAsync(otherReview, ItemStatus.Done, changes);

        Assert.Equal(("ask", Planning, "agent"), RunConfigOf(build));
        Assert.True(JsonDocument.Parse(build.Data!).RootElement.GetProperty("readsReview").GetBoolean());
        Assert.False(JsonDocument.Parse(otherBuild.Data!).RootElement.TryGetProperty("readsReview", out _));
        Assert.Empty(await RefusalsOfAsync(build.Id));
        Assert.Equal([$"{otherReview} asked for changes: changes: archive after 30 days"], await RefusalsOfAsync(otherBuild.Id));

        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
        await host.Host.PostJson(new { }, $"/api/flow-executions/{otherExecution.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_task_target_takes_the_run_config_of_the_first_node_over_its_own()
    {
        const string target = "FT-70411-108";

        await SeedTaskAsync(target, "Write the report", "Describe the report", "The report exists");
        await SetRunConfigAsync(target, """{"approval":"auto","createTasks":["anything"],"nextStep":"agent"}""");

        var flow = await SaveFlowAsync("Run config claimed", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, TaskTarget(target));
        var task = Assert.Single(await TasksOfAsync(execution.Id));

        Assert.Equal(("ask", "", "flow"), RunConfigOf(task));
        Assert.Equal("The report exists", Text(JsonDocument.Parse(task.Data!).RootElement, "doneWhen"));

        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // The linear flow with the flow's mode and the build node's own set.
    private static FlowDefinitionInput WithBuildMode(FlowDefinitionInput definition, string? flowMode, string buildMode)
    {
        return definition with { Approval = flowMode, Nodes = definition.Nodes.Select(node => node.Id == "build" ? node with { Approval = buildMode } : node).ToList() };
    }

    private async Task CloseAsync(string id, ItemStatus status, string resolution)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var item = await db.LocalItems.SingleAsync(row => row.Id == id);

        item.Resolution = resolution;
        await ItemStatusChange.SetAsync(db, item, status, "human", null, CancellationToken.None);
    }

    private async Task<List<string>> RefusalsOfAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await HandoffGates.RefusalsAsync(db, await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId), CancellationToken.None);
    }

    private static (string?, string, string?) RunConfigOf(LocalItem task)
    {
        using var data = JsonDocument.Parse(task.Data!);
        var config = data.RootElement.GetProperty("runConfig");

        return (config.GetProperty("approval").GetString(), string.Join(",", config.GetProperty("createTasks").EnumerateArray().Select(value => value.GetString())), config.GetProperty("nextStep").GetString());
    }

    private static List<string?> DependenciesOf(LocalItem task) => JsonDocument.Parse(task.Data!).RootElement.GetProperty("dependsOn").EnumerateArray().Select(value => value.GetString()).ToList();

    // A review the predecessor's agent handed to a person: the person's task, in the execution, and the gated hand-off.
    private async Task<string> SeedReviewAsync(LocalItem from, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var id = $"HT-{from.Id}-{Guid.NewGuid():N}"[..24];
        var data = JsonSerializer.Serialize(new { flowExecutionId = FlowTaskData.ExecutionIdOf(from.Data), flowNodeId = FlowTaskData.NodeIdOf(from.Data) });

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Human, PbiId = from.PbiId, Vault = PowerLoomHost.Vault, ParentId = from.Id, Title = "Review the plan", Status = status, Assignee = "human", Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();
        await db.Database.ExecuteSqlAsync($"insert into handoff (from_task_id, from_agent, to_kind, to_item_id, intent, gate, body) values ({from.Id}, {Builder}, 'human', {id}, 'review', 'approve', 'Review the plan.')");

        return id;
    }

    private async Task SetRunConfigAsync(string taskId, string runConfig)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync($"update local_item set data = data || jsonb_build_object('runConfig', {runConfig}::jsonb) where id = {taskId}");
    }

    // trigger → plan (required) → build (required) → review (optional).
    private static FlowDefinitionInput Linear(string planner)
    {
        return new FlowDefinitionInput(
            [Trigger(), Agent("plan", planner, Planning, "Plan {target}"), Agent("build", Builder, Building), Agent("review", Builder, Reviewing)],
            [Edge("e1", "trigger", "plan"), Edge("e2", "plan", "build"), Edge("e3", "build", "review", "optional")]);
    }

    // trigger → a, trigger → b, a → c, b → c (all required).
    private static FlowDefinitionInput FanIn()
    {
        return new FlowDefinitionInput(
            [Trigger(), Agent("a", Builder, Building), Agent("b", Builder, Building), Agent("c", Builder, Reviewing)],
            [Edge("e1", "trigger", "a"), Edge("e2", "trigger", "b"), Edge("e3", "a", "c"), Edge("e4", "b", "c")]);
    }

    private static FlowNodeInput Trigger() => new("trigger", "trigger", null, null, null, null, new FlowPosition(40, 160));

    private static FlowNodeInput Agent(string id, string agent, string kind, string title = "{kind} for {flow}") => new(id, "agent", agent, kind, title, 1, new FlowPosition(320, 80));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind = "required") => new(id, from, to, kind);

    private static RunFlowInput PbiTarget() => new(PowerLoomHost.Vault, new FlowTargetInput("pbi", AdoId, null));

    private static RunFlowInput TaskTarget(string itemId) => new(PowerLoomHost.Vault, new FlowTargetInput("task", null, itemId));

    private static RunFlowInput NewTaskTarget(string title, string description, string acceptanceCriteria, List<string>? repos = null) => new(PowerLoomHost.Vault, new FlowTargetInput("new-task", null, null, title, description, acceptanceCriteria, repos));

    private static string? Text(JsonElement element, string name) => element.GetProperty(name).GetString();

    private static string? NodeOf(LocalItem task) => FlowTaskData.NodeIdOf(task.Data);

    private static List<(string, string?, string, int, string, string)> Shaped(IEnumerable<FlowStepView> steps) => steps.Select(step => (step.NodeId, step.ItemId, step.Status, step.Runs, step.Agent, step.Kind)).ToList();

    private async Task<SavedFlow> SaveFlowAsync(string name, FlowDefinitionInput definition)
    {
        return (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, definition), "/api/flows").Receive<SavedFlow>())!;
    }

    // The run and everything it set off (the dispatch, the claim, the runner's start), tracked.
    private async Task<(FlowExecutionView Execution, ITrackedSession Session)> RunAsync(string flowId, RunFlowInput input)
    {
        FlowExecutionView? execution = null;
        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ => execution = await host.Host.PostJson(input, $"/api/flows/{flowId}/run").Receive<FlowExecutionView>()));

        return (execution!, session);
    }

    private async Task<string> RefusedAsync(string flowId, RunFlowInput input, int status)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(input).ToUrl($"/api/flows/{flowId}/run");
            scenario.StatusCodeShouldBe(status);
        });

        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString() ?? "";
    }

    private async Task<int> ExecutionCountAsync(string flowId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.CountAsync(execution => execution.FlowId == flowId);
    }

    private async Task SetStatusAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task SeedTaskAsync(string id, string title = "The target task", string description = "Describe it", string doneWhen = "It is done", ItemStatus status = ItemStatus.Open, string assignee = "agent:*", int? pbiId = AdoId, string[]? repos = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var fields = new Dictionary<string, object?> { ["goal"] = doneWhen, ["doneWhen"] = doneWhen, ["createdBy"] = "user" };

        if (repos is not null)
            fields["repos"] = repos;

        var data = JsonSerializer.Serialize(fields);

        db.LocalItems.Add(new LocalItem { Id = id, Kind = "planning", PbiId = pbiId, Vault = PowerLoomHost.Vault, Title = title, Body = description, Status = status, Assignee = assignee, Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    // Runs the flow, closes the first node's task and advances: the task the engine created for the second node.
    private async Task<LocalItem> LaterTaskOfAsync(SavedFlow flow, RunFlowInput target)
    {
        var (execution, _) = await RunAsync(flow.Id, target);
        var first = Assert.Single(await TasksOfAsync(execution.Id));

        await EndTaskAsync(first.Id, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        var later = Assert.Single(await TasksOfAsync(execution.Id), task => task.Id != first.Id);

        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();

        return later;
    }

    private static List<string?> ReposOf(LocalItem task) => JsonDocument.Parse(task.Data!).RootElement.GetProperty("repos").EnumerateArray().Select(repo => repo.GetString()).ToList();

    private async Task<FlowAdvanceResult> AdvanceAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<FlowAdvancer>().AdvanceAsync(executionId, CancellationToken.None);
    }

    private async Task<List<FlowStepView>> StepsAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var execution = await db.FlowExecutions.AsNoTracking().SingleAsync(row => row.Id == executionId);

        return await FlowSteps.ComputeAsync(db, execution, CancellationToken.None);
    }

    // What the runner does at the end of a run: a run row with its outcome, and the task's status.
    private async Task<long> EndTaskAsync(string taskId, ItemStatus status, string agent)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var run = new AgentRun { PbiId = AdoId, ItemId = taskId, Stage = agent, Outcome = RunOutcome.Success, EndedAt = DateTime.UtcNow };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();
        await db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));

        return run.Id;
    }

    private async Task<List<LocalItem>> TasksOfAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await FlowExecutionTasks.LoadAllAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), executionId, CancellationToken.None);
    }

    private async Task<List<HandoffRow>> HandoffsIntoAsync(string itemId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database
            .SqlQuery<HandoffRow>($"""select from_task_id as "FromTaskId", from_agent as "FromAgent", from_run_id as "FromRunId", to_kind as "ToKind", intent as "Intent", gate as "Gate", body as "Body", refs::text as "Refs", status as "Status" from handoff where to_item_id = {itemId} order by id""")
            .ToListAsync();
    }

    private async Task<string?> LastStatusActorAsync(string itemId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityId == itemId).OrderByDescending(row => row.Id).Select(row => row.Actor).FirstOrDefaultAsync();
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

    private async Task<List<CronEntry>> CronEntriesAsync()
    {
        var entries = new List<CronEntry>();

        foreach (var source in host.Host.Services.GetServices<ICronSource>())
            entries.AddRange(await source.EntriesAsync(CancellationToken.None));

        return entries;
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedAgentAsync(db, Planner, enabled: true, [Planning]);
        await SeedAgentAsync(db, Builder, enabled: false, [Planning, Building, Reviewing, Implementing]);
        await SeedAgentAsync(db, Refiner, enabled: false, [ItemKinds.Refinement, ItemKinds.Test, ItemKinds.Planning]);
        await _ado.EnableAsync(db);

        if (!await db.WorkItems.AnyAsync(row => row.AdoId == AdoId))
            db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Flow engine PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        // An open refinement task on the PBI: the Tasks page's one-per-PBI rule would refuse a second one.
        if (!await db.LocalItems.AnyAsync(row => row.Id == OpenRefinement))
            db.LocalItems.Add(new LocalItem { Id = OpenRefinement, Kind = ItemKinds.Refinement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Refine the PBI", Status = ItemStatus.Open, Assignee = "agent:*", HeldBy = "[]" });

        await db.SaveChangesAsync();
    }

    // No schedule: the planner runs only when the engine dispatches it.
    private static Task SeedAgentAsync(PowerLoomDbContext db, string id, bool enabled, string[] handles)
    {
        var definition = JsonSerializer.Serialize(new { id, label = id, enabled, handles, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        return db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({id}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private sealed class HandoffRow
    {
        public string FromTaskId { get; set; } = "";

        public string FromAgent { get; set; } = "";

        public long? FromRunId { get; set; }

        public string ToKind { get; set; } = "";

        public string Intent { get; set; } = "";

        public string Gate { get; set; } = "";

        public string Body { get; set; } = "";

        public string Refs { get; set; } = "";

        public string Status { get; set; } = "";
    }
}
