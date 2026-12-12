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
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text.Json;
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
    private const string WaitingOnAPerson = "[\"Waiting for you: HT-70411-001\"]";
    private const string OpenRefinement = "RT-70411-001";
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    private readonly FlowTestAdo _ado = new();

    public Task InitializeAsync() => SeedAsync();

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await FlowTestExecutions.CancelActiveAsync(db);
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id IN ({Planner}, {Builder}, {Refiner})");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task A_run_creates_the_first_task_pinned_to_its_agent_and_the_runner_callback_creates_no_next_one()
    {
        var flow = await SaveFlowAsync("Engine flow", Linear(Planner));
        var (execution, run) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));
        var data = JsonDocument.Parse(plan.Data!).RootElement;

        // The first node's task: pinned, marked, numbered on the PBI; the dispatcher claimed it right away.
        Assert.Equal(("running", 1), (execution.Status, execution.FlowVersion));
        Assert.StartsWith($"XT-{AdoId}-", plan.Id);
        Assert.Equal(($"agent:{Planner}", Planning, AdoId, (string?)null, $"Plan PBI-{AdoId}"), (plan.Assignee, plan.Kind, plan.PbiId, plan.ParentId, plan.Title));
        Assert.Equal((execution.Id, "plan", flow.Id, 1, $"{execution.Id}:plan", "flow"), (plan.FlowExecutionId, Text(data, "flowNodeId"), Text(data, "flowId"), data.GetProperty("flowVersion").GetInt32(), Text(data, "key"), Text(data, "createdBy")));
        Assert.False(data.TryGetProperty("goal", out _));
        Assert.Equal(("task", plan.Id), (execution.TargetKind, execution.ItemId));
        Assert.Null(plan.CreatedByRun);
        Assert.Contains(run.Executed.MessagesOf<DispatchAgent>(), message => message.AgentId == Planner);
        Assert.Contains(host.Host.Services.GetRequiredService<Probes.FakeRunnerClient>().Requests, request => request.TaskId == plan.Id);
        // The run's answer lists the steps (the dispatch races the answer, so the task's status is read afterwards).
        Assert.Equal([("plan", plan.Id), ("build", null), ("review", null)], execution.Steps.Select(step => (step.NodeId, step.ItemId)));
        Assert.Equal([("plan", plan.Id, "in-progress", 0, Planner, Planning), ("build", null, "pending", 0, Builder, Building), ("review", null, "pending", 0, Builder, Reviewing)], Shaped(await StepsAsync(execution.Id)));

        // The runner ends the task and calls back: the engine creates nothing for the next node, whose task is the planner's
        // hand-off (packages/agents), and the execution waits for it.
        var runId = await EndTaskAsync(plan.Id, ItemStatus.Done, Planner);
        var completed = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CompletedRunRequest(runId, RunOutcome.Success, null)).ToUrl($"/api/agent-runs/{plan.Id}/completed");
            scenario.StatusCodeShouldBe(202);
        }));

        Assert.Single(completed.Executed.MessagesOf<AgentRunCompleted>());
        Assert.Single(await TasksOfAsync(execution.Id));
        Assert.Equal("running", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Equal([("plan", plan.Id, "done", 1, Planner, Planning), ("build", null, "pending", 0, Builder, Building), ("review", null, "pending", 0, Builder, Reviewing)], Shaped(await StepsAsync(execution.Id)));

        // The agent's hand-off creates the called node's task; the engine finds it by its key, dispatches its agent and waits for it.
        var build = await HandOffAsync(execution.Id, plan, "build", Building, Builder);
        var advanced = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => AdvanceAsync(execution.Id));

        Assert.Contains(advanced.Executed.MessagesOf<DispatchAgent>(), message => message.AgentId == Builder);
        Assert.Equal(2, (await TasksOfAsync(execution.Id)).Count);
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
    public async Task Fan_in_creates_no_task_for_the_node_the_predecessors_call_and_advancing_twice_creates_nothing_twice()
    {
        await SeedTaskAsync(TargetTask, "Write the report", "Describe the report");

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
        Assert.Equal($"Fan in → {Building} for Fan in: continue with the task Write the report\n\nDescribe the report", targetHandoff.Body);
        Assert.Equal($$"""{"items": ["{{TargetTask}}"], "notes": [], "results": []}""", targetHandoff.Refs);

        await EndTaskAsync(a.Id, ItemStatus.Done, Builder);
        await EndTaskAsync(b.Id, ItemStatus.Done, Builder);
        await Task.WhenAll(AdvanceAsync(execution.Id), AdvanceAsync(execution.Id));

        // Both predecessors are done and the engine still creates nothing: the third node's task is made by their hand-offs.
        Assert.Equal(2, (await TasksOfAsync(execution.Id)).Count);
        Assert.Equal("running", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Equal([("a", a.Id, "done", 1, Builder, Building), ("b", b.Id, "done", 1, Builder, Building), ("c", null, "pending", 0, Builder, Reviewing)], Shaped(await StepsAsync(execution.Id)));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // The contract with packages/agents: the task an agent's hand-off makes for a called node carries the node's key, so it
    // stands for the node; a second hand-off joins it, and the execution is done once it and everything else is closed.
    [Fact]
    public async Task A_task_made_by_two_hand_offs_stands_for_its_node_and_the_execution_finishes_when_it_does()
    {
        var flow = await SaveFlowAsync("Fan in by hand-off", FanIn());
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var a = Assert.Single(await TasksOfAsync(execution.Id), task => NodeOf(task) == "a");
        var b = Assert.Single(await TasksOfAsync(execution.Id), task => NodeOf(task) == "b");

        await EndTaskAsync(a.Id, ItemStatus.Done, Builder);

        var c = await HandOffAsync(execution.Id, a, "c", Reviewing, Builder);

        await JoinAsync(c, b);
        await EndTaskAsync(b.Id, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        Assert.Equal([a.Id, b.Id], DependenciesOf(await LoadTaskAsync(c.Id)));
        Assert.Equal(2, (await HandoffsIntoAsync(c.Id)).Count);
        Assert.Equal("running", (await LoadExecutionAsync(execution.Id)).Status);

        await EndTaskAsync(c.Id, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Equal(3, (await TasksOfAsync(execution.Id)).Count);
    }

    [Fact]
    public async Task A_cancelled_predecessor_cancels_the_execution_and_a_cancel_cancels_the_waiting_tasks()
    {
        var flow = await SaveFlowAsync("Cancel me", Linear(Builder));
        var (failing, _) = await RunAsync(flow.Id, PbiTarget());
        var first = Assert.Single(await TasksOfAsync(failing.Id));

        // A person cancels the first node's task: the close endpoint's hook fails the execution; nothing follows.
        await host.Host.PostJson(new CloseRequest(AdoId, CloseDecision.Cancel, null, false), $"/api/items/{first.Id}/close").Receive<ClosedItem>();

        var failed = await LoadExecutionAsync(failing.Id);

        Assert.Equal("cancelled", failed.Status);
        Assert.Equal($"Step \"Plan PBI-{AdoId}\" ({first.Id}) was cancelled.", failed.Error);
        Assert.NotNull(failed.FinishedAt);
        Assert.Single(await TasksOfAsync(failing.Id));
        Assert.Equal([("plan", first.Id, "cancelled", 0, Builder, Planning), ("build", null, "skipped", 0, Builder, Building), ("review", null, "skipped", 0, Builder, Reviewing)], Shaped(await StepsAsync(failing.Id)));

        // The user cancels the next execution on the PBI: its waiting agent task is cancelled as a person would.
        var (cancelling, _) = await RunAsync(flow.Id, PbiTarget());
        var waiting = Assert.Single(await TasksOfAsync(cancelling.Id));
        var cancelled = await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{cancelling.Id}/cancel").Receive<FlowExecutionView>();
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
        var flow = await SaveFlowAsync("Refine again", new FlowDefinitionInput([Agent("refine", Refiner, ItemKinds.Refinement, "Refine {pbi} again")], []));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var refinement = Assert.Single(await TasksOfAsync(execution.Id));

        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(OpenRefinement)).Status);
        Assert.StartsWith($"RT-{AdoId}-", refinement.Id);
        Assert.NotEqual(OpenRefinement, refinement.Id);
        Assert.Equal(($"agent:{Refiner}", ItemKinds.Refinement, $"Refine PBI-{AdoId} again"), (refinement.Assignee, refinement.Kind, refinement.Title));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task The_ticker_lists_every_running_execution_and_its_message_advances_one_the_runner_closed_itself()
    {
        var flow = await SaveFlowAsync("Ticked", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));
        var entries = await CronEntriesAsync();

        Assert.Contains(entries, entry => entry.Key == $"flow:{execution.Id}" && entry.Cron == FlowCronSource.Cron && entry.Message is AdvanceFlowExecution advance && advance.ExecutionId == execution.Id);

        // The runner closed the task straight in the database (no callback reached a hook): the tick's advance finds it,
        // settles nothing (the next node's task is the planner's hand-off) and creates no task.
        await EndTaskAsync(plan.Id, ItemStatus.Done, Builder);

        using (var scope = host.Host.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<IMessageBus>().InvokeAsync(new AdvanceFlowExecution(execution.Id));

        Assert.Single(await TasksOfAsync(execution.Id));
        Assert.Equal("running", (await LoadExecutionAsync(execution.Id)).Status);

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();

        Assert.DoesNotContain(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");
    }

    // An execution waiting for days costs the ticker nothing: the tick lists it only when one of its items changed since its last advance, when this
    // process never advanced it or did so ForcedAfter ago, when a start node has no task, or when an agent's task of it waits for a dispatch (it has no
    // hold on it: a runner slot was busy, a retry is due). The tests hold their task, as the dispatcher does a task that waits for someone.
    [Fact]
    public async Task The_ticker_lists_an_execution_while_an_agents_task_of_it_has_no_hold_and_leaves_it_out_once_the_task_is_held()
    {
        var flow = await SaveFlowAsync("Waits for a dispatch", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await SetUpdatedAtAsync(plan.Id, DateTime.UtcNow.AddHours(-1));
        await AdvanceAsync(execution.Id);

        Assert.Contains(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");

        await SetHeldByAsync(plan.Id, WaitingOnAPerson);

        Assert.DoesNotContain(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");

        await SetHeldByAsync(plan.Id, "[]");

        Assert.Contains(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");
    }

    [Fact]
    public async Task The_ticker_leaves_out_an_execution_nothing_touched_and_lists_it_again_when_an_item_changed_or_its_last_advance_is_old()
    {
        var flow = await SaveFlowAsync("Quiet", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await SetHeldByAsync(plan.Id, WaitingOnAPerson);
        await SetUpdatedAtAsync(plan.Id, DateTime.UtcNow.AddHours(-1));
        await AdvanceAsync(execution.Id);

        Assert.DoesNotContain(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");

        await SetUpdatedAtAsync(plan.Id, DateTime.UtcNow);

        Assert.Contains(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");

        await SetUpdatedAtAsync(plan.Id, DateTime.UtcNow.AddHours(-1));
        await AdvanceAsync(execution.Id);

        Assert.DoesNotContain(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");

        host.Host.Services.GetRequiredService<Probes.TestClock>().HeldAt = DateTimeOffset.UtcNow + FlowTickLog.ForcedAfter + TimeSpan.FromMinutes(1);

        try
        {
            Assert.Contains(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");
        }
        finally
        {
            host.Host.Services.GetRequiredService<Probes.TestClock>().HeldAt = null;
        }
    }

    [Fact]
    public async Task The_ticker_lists_a_quiet_execution_whose_start_node_has_no_task_or_whose_definition_cannot_be_read()
    {
        var flow = await SaveFlowAsync("Quiet but broken", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await SetHeldByAsync(plan.Id, WaitingOnAPerson);
        await SetUpdatedAtAsync(plan.Id, DateTime.UtcNow.AddHours(-1));
        await AdvanceAsync(execution.Id);

        Assert.DoesNotContain(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");

        await ExecuteSqlAsync($"update local_item set data = data - 'key' where id = {plan.Id}");

        Assert.Contains(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");

        await ExecuteSqlAsync($"update local_item set data = jsonb_set(data, '{{key}}', to_jsonb({execution.Id + ":plan"}::text)) where id = {plan.Id}");

        Assert.DoesNotContain(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");

        var definition = await ExecutionDefinitionAsync(execution.Id);

        await ExecuteSqlAsync($"update flow_execution set definition = '\"unreadable\"'::jsonb where id = {execution.Id}");

        try
        {
            Assert.Contains(await CronEntriesAsync(), entry => entry.Key == $"flow:{execution.Id}");
        }
        finally
        {
            await ExecuteSqlAsync($"update flow_execution set definition = {definition}::jsonb where id = {execution.Id}");
        }
    }

    // A tick dispatches the agents of an execution's open tasks only when the advance created tasks or an item changed since the last advance, and an agent
    // once a minute however many ask; the hooks dispatch every time. The clock is held so the minute can't change in the middle of the test.
    [Fact]
    public async Task A_tick_dispatches_an_agent_only_when_something_changed_and_once_a_minute_while_a_hook_dispatches_every_time()
    {
        var clock = host.Host.Services.GetRequiredService<Probes.TestClock>();
        var moment = DateTimeOffset.UtcNow;

        clock.HeldAt = moment;

        try
        {
            var flow = await SaveFlowAsync("Tick dispatch", Linear(Builder));
            var (execution, _) = await RunAsync(flow.Id, PbiTarget());
            var plan = Assert.Single(await TasksOfAsync(execution.Id));

            await SetHeldByAsync(plan.Id, WaitingOnAPerson);
            await SetUpdatedAtAsync(plan.Id, moment.UtcDateTime.AddHours(-1));

            Assert.True(await DispatchesBuilderAsync(execution.Id, fromTick: false));
            Assert.False(await DispatchesBuilderAsync(execution.Id, fromTick: true));

            await SetUpdatedAtAsync(plan.Id, DateTime.UtcNow);

            Assert.True(await DispatchesBuilderAsync(execution.Id, fromTick: true));

            await SetUpdatedAtAsync(plan.Id, DateTime.UtcNow);

            Assert.False(await DispatchesBuilderAsync(execution.Id, fromTick: true));
            Assert.True(await DispatchesBuilderAsync(execution.Id, fromTick: false));

            clock.HeldAt = moment.AddMinutes(1);
            await SetUpdatedAtAsync(plan.Id, DateTime.UtcNow);

            Assert.True(await DispatchesBuilderAsync(execution.Id, fromTick: true));
        }
        finally
        {
            clock.HeldAt = null;
        }
    }

    // An agent's task with no hold on it waits only for a dispatch (a runner slot was busy when the last one came), so a tick sends it though nothing changed.
    [Fact]
    public async Task A_tick_dispatches_an_agent_whose_task_has_no_hold_though_nothing_changed_and_not_once_the_task_is_held()
    {
        var clock = host.Host.Services.GetRequiredService<Probes.TestClock>();
        var moment = DateTimeOffset.UtcNow;

        clock.HeldAt = moment;

        try
        {
            var flow = await SaveFlowAsync("Waiting tick dispatch", Linear(Builder));
            var (execution, _) = await RunAsync(flow.Id, PbiTarget());
            var plan = Assert.Single(await TasksOfAsync(execution.Id));

            await SetUpdatedAtAsync(plan.Id, moment.UtcDateTime.AddHours(-1));

            Assert.True(await DispatchesBuilderAsync(execution.Id, fromTick: true));

            clock.HeldAt = moment.AddMinutes(1);
            await SetHeldByAsync(plan.Id, WaitingOnAPerson);

            Assert.False(await DispatchesBuilderAsync(execution.Id, fromTick: true));
        }
        finally
        {
            clock.HeldAt = null;
        }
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

        Assert.Equal("cancelled", advanced.Status);
        Assert.Empty(advanced.CreatedTaskIds);
        Assert.Equal($"""Step "Plan PBI-{AdoId}" ({plan.Id}) was deleted.""", failed.Error);
        Assert.NotNull(failed.FinishedAt);
        Assert.Equal([("plan", plan.Id, "deleted", 0, Builder, Planning), ("build", null, "skipped", 0, Builder, Building), ("review", null, "skipped", 0, Builder, Reviewing)], Shaped(await StepsAsync(execution.Id)));
        Assert.Equal("cancelled", (await AdvanceAsync(execution.Id)).Status);
        Assert.Empty(await TasksOfAsync(execution.Id));
    }

    [Fact]
    public async Task A_task_target_becomes_the_first_agents_task_keeps_its_data_and_closes_like_any_node_task()
    {
        const string target = "FT-70411-101";

        await SeedTaskAsync(target, "Write the report", "Describe the report");

        var flow = await SaveFlowAsync("Task first", Linear(Planner));
        var (execution, run) = await RunAsync(flow.Id, TaskTarget(target));
        var task = Assert.Single(await TasksOfAsync(execution.Id));
        var data = JsonDocument.Parse(task.Data!).RootElement;

        // The flow decides the agent and the kind; title, description and the rest of the data stay the task's own.
        Assert.Equal(("task", target, (int?)AdoId), (execution.TargetKind, execution.ItemId, execution.PbiId));
        Assert.Equal((target, $"agent:{Planner}", Planning, "Write the report", "Describe the report", AdoId), (task.Id, task.Assignee, task.Kind, task.Title, task.Body, task.PbiId));
        Assert.Equal((execution.Id, "plan", flow.Id, 1, $"{execution.Id}:plan"), (task.FlowExecutionId, Text(data, "flowNodeId"), Text(data, "flowId"), data.GetProperty("flowVersion").GetInt32(), Text(data, "key")));
        Assert.Equal(("user", false), (Text(data, "createdBy"), data.TryGetProperty("doneWhen", out _)));
        Assert.Contains(run.Executed.MessagesOf<DispatchAgent>(), message => message.AgentId == Planner);
        Assert.Contains(host.Host.Services.GetRequiredService<Probes.FakeRunnerClient>().Requests, request => request.TaskId == target);
        Assert.Equal([("plan", target), ("build", null), ("review", null)], execution.Steps.Select(step => (step.NodeId, step.ItemId)));

        // It closes as any node task does: the engine creates no next node, the hand-off of its agent does, and the last
        // one finishes the execution.
        var runId = await EndTaskAsync(target, ItemStatus.Done, Planner);

        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CompletedRunRequest(runId, RunOutcome.Success, null)).ToUrl($"/api/agent-runs/{target}/completed");
            scenario.StatusCodeShouldBe(202);
        }));

        Assert.Single(await TasksOfAsync(execution.Id));

        var build = await HandOffAsync(execution.Id, await LoadTaskAsync(target), "build", Building, Builder);

        Assert.Equal([target], DependenciesOf(await LoadTaskAsync(build.Id)));

        await EndTaskAsync(build.Id, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);
    }

    // The other start nodes' tasks are the engine's own, so they carry the target task's repos (the later nodes' tasks are
    // the hand-offs of agents, which carry their run's).
    [Fact]
    public async Task The_other_start_nodes_task_carries_the_repos_of_the_target_task()
    {
        const string target = "FT-70411-201";

        await SeedTaskAsync(target, pbiId: null, repos: ["flowdev-sample"]);

        var other = await OtherStartTaskOfAsync(await SaveFlowAsync("Repos on", FanIn()), TaskTarget(target));

        Assert.Equal(["flowdev-sample"], ReposOf(other));
    }

    [Fact]
    public async Task The_other_start_nodes_task_has_no_repos_when_the_target_task_has_none()
    {
        const string target = "FT-70411-202";

        await SeedTaskAsync(target, pbiId: null);

        var other = await OtherStartTaskOfAsync(await SaveFlowAsync("Repos off", FanIn()), TaskTarget(target));

        Assert.False(JsonDocument.Parse(other.Data!).RootElement.TryGetProperty("repos", out _));
    }

    // A step the engine makes for the target task runs on the model its person chose for the target, as a child of any other task does.
    [Fact]
    public async Task The_other_start_nodes_task_runs_on_the_model_chosen_for_the_target_task()
    {
        const string target = "FT-70411-203";

        await SeedTaskAsync(target, pbiId: null, runModel: new RunModel("gpt-6.1-sol", "low"));

        var other = await OtherStartTaskOfAsync(await SaveFlowAsync("Model on", FanIn()), TaskTarget(target));
        var runModel = JsonDocument.Parse(other.Data!).RootElement.GetProperty("runModel");

        Assert.Equal(("gpt-6.1-sol", "low"), (runModel.GetProperty("model").GetString(), runModel.GetProperty("effort").GetString()));
    }

    [Fact]
    public async Task The_other_start_nodes_task_has_no_model_when_the_target_task_has_none()
    {
        const string target = "FT-70411-204";

        await SeedTaskAsync(target, pbiId: null);

        var other = await OtherStartTaskOfAsync(await SaveFlowAsync("Model off", FanIn()), TaskTarget(target));

        Assert.False(JsonDocument.Parse(other.Data!).RootElement.TryGetProperty("runModel", out _));
    }

    [Fact]
    public async Task The_tasks_of_a_PBI_execution_get_no_repos()
    {
        var other = await OtherStartTaskOfAsync(await SaveFlowAsync("Repos PBI", FanIn()), PbiTarget());

        Assert.False(JsonDocument.Parse(other.Data!).RootElement.TryGetProperty("repos", out _));
    }

    [Fact]
    public async Task A_task_that_cannot_be_taken_is_refused_and_leaves_no_execution_behind()
    {
        await SeedTaskAsync("FT-70411-102", status: ItemStatus.InProgress);
        await SeedTaskAsync("FT-70411-103", assignee: "human");
        await SeedTaskAsync("FT-70411-104");

        var flow = await SaveFlowAsync("Take it", Linear(Builder));

        Assert.Contains("is in-progress; a flow starts only on a task no agent works on", await RefusedAsync(flow.Id, TaskTarget("FT-70411-102"), 409));
        Assert.Contains("is assigned to human, not to an agent", await RefusedAsync(flow.Id, TaskTarget("FT-70411-103"), 409));
        Assert.Equal(0, await ExecutionCountAsync(flow.Id));

        var (taken, _) = await RunAsync(flow.Id, TaskTarget("FT-70411-104"));

        Assert.Contains($"{taken.Id} (flow \"Take it\") is still active on task FT-70411-104: a task has one active flow execution at a time", await RefusedAsync(flow.Id, TaskTarget("FT-70411-104"), 409));
        Assert.Equal(1, await ExecutionCountAsync(flow.Id));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{taken.Id}/cancel").Receive<FlowExecutionView>();
    }

    // The model a person chose (data.runModel) is not one of the claim's markers, so the claim rewrites runConfig and leaves the model.
    [Fact]
    public async Task A_flows_claim_keeps_the_model_its_task_was_created_with()
    {
        var flow = await SaveFlowAsync("Held with a model", Linear(Builder));
        var held = await CreateForFlowAsync(flow.Id, "gpt-6.1-sol");

        await RunAsync(flow.Id, TaskTarget(held));

        var claimed = JsonDocument.Parse((await LoadTaskAsync(held)).Data!).RootElement;

        Assert.Equal("gpt-6.1-sol", claimed.GetProperty("runModel").GetProperty("model").GetString());
        Assert.True(claimed.TryGetProperty("runConfig", out _));
    }

    // New task → Create and run: the task is created for the flow's first agent and blocked, so no dispatch runs it; the flow's
    // start claims it (open, hold cleared, markers set). The hold only keeps the dispatcher off, so another flow's start takes it too.
    [Fact]
    public async Task A_task_created_for_a_flow_waits_blocked_for_its_first_agent_until_a_flow_claims_it()
    {
        var flow = await SaveFlowAsync("Held for it", Linear(Builder));
        var other = await SaveFlowAsync("Held for another", Linear(Planner));
        var held = await CreateForFlowAsync(flow.Id);
        var heldForOther = await CreateForFlowAsync(other.Id);
        var waiting = await LoadTaskAsync(held);

        Assert.Equal(($"agent:{Builder}", ItemStatus.Blocked, flow.Id, "user"), (waiting.Assignee, waiting.Status, FlowTasks.HeldForOf(waiting.Data), Text(JsonDocument.Parse(waiting.Data!).RootElement, "createdBy")));
        Assert.Equal(["Waits for its flow Held for it to start."], JsonSerializer.Deserialize<string[]>(waiting.HeldBy)!);
        Assert.Equal(($"agent:{Planner}", ItemStatus.Blocked), ((await LoadTaskAsync(heldForOther)).Assignee, (await LoadTaskAsync(heldForOther)).Status));
        Assert.DoesNotContain(held, await OpenTaskIdsAsync(Builder));

        var (execution, _) = await RunAsync(flow.Id, TaskTarget(held));
        var claimed = await LoadTaskAsync(held);
        var data = JsonDocument.Parse(claimed.Data!).RootElement;

        Assert.Equal(("running", held), (execution.Status, execution.ItemId));
        Assert.Equal(($"agent:{Builder}", Planning, ItemStatus.Open, "[]"), (claimed.Assignee, claimed.Kind, claimed.Status, claimed.HeldBy));
        Assert.Equal((execution.Id, "plan", $"{execution.Id}:plan", flow.Id), (claimed.FlowExecutionId, Text(data, "flowNodeId"), Text(data, "key"), Text(data, "forFlow")));
        Assert.Equal(ItemStatus.Blocked, (await LoadTaskAsync(heldForOther)).Status);

        var (otherStart, _) = await RunAsync(flow.Id, TaskTarget(heldForOther));
        var taken = await LoadTaskAsync(heldForOther);

        Assert.Equal(("running", heldForOther), (otherStart.Status, otherStart.ItemId));
        Assert.Equal(($"agent:{Builder}", ItemStatus.Open, "[]", otherStart.Id), (taken.Assignee, taken.Status, taken.HeldBy, taken.FlowExecutionId));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{otherStart.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_task_for_a_flow_that_is_not_in_the_vault_is_refused()
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CreateTaskRequest(PowerLoomHost.Vault, "research", "Write the report", "Describe the report", null, null, null, FlowId: "no-such-flow")).ToUrl("/api/tasks");
            scenario.StatusCodeShouldBe(404);
        });

        Assert.Contains($"Flow no-such-flow isn't in vault {PowerLoomHost.Vault}.", await result.ReadAsTextAsync());
    }

    [Fact]
    public async Task A_new_task_target_creates_the_task_for_the_first_agent_with_the_markers()
    {
        var flow = await SaveFlowAsync("From scratch", Linear(Builder));

        Assert.Contains("Title: 1 to 120 characters required", await RefusedAsync(flow.Id, NewTaskTarget(" ", "Describe the report"), 400));
        Assert.Equal(0, await ExecutionCountAsync(flow.Id));

        var (execution, _) = await RunAsync(flow.Id, NewTaskTarget("Write the report", "Describe the report"));
        var task = Assert.Single(await TasksOfAsync(execution.Id));
        var data = JsonDocument.Parse(task.Data!).RootElement;

        Assert.Equal(("task", task.Id, (int?)null), (execution.TargetKind, execution.ItemId, execution.PbiId));
        Assert.StartsWith("XT-", task.Id);
        Assert.Equal(($"agent:{Builder}", Planning, (int?)null, PowerLoomHost.Vault, "Write the report", "Describe the report"), (task.Assignee, task.Kind, task.PbiId, task.Vault, task.Title, task.Body));
        Assert.Equal((execution.Id, "plan", $"{execution.Id}:plan", false, "user"), (task.FlowExecutionId, Text(data, "flowNodeId"), Text(data, "key"), data.TryGetProperty("doneWhen", out _), Text(data, "createdBy")));
        Assert.Equal([("plan", task.Id, "open", 0, Builder, Planning), ("build", null, "pending", 0, Builder, Building), ("review", null, "pending", 0, Builder, Reviewing)], Shaped(await StepsAsync(execution.Id)));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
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

            Assert.Contains("Not among the vault's enabled repositories: Nope.", await RefusedAsync(flow.Id, NewTaskTarget("Write the report", "Describe the report", ["Nope"]), 400));
            Assert.Equal(0, await ExecutionCountAsync(flow.Id));

            var (execution, _) = await RunAsync(flow.Id, NewTaskTarget("Write the report", "Describe the report", [repoName]));
            var task = Assert.Single(await TasksOfAsync(execution.Id));

            Assert.Equal([repoName], JsonDocument.Parse(task.Data!).RootElement.GetProperty("repos").EnumerateArray().Select(repo => repo.GetString()));

            await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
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

        var definition = new FlowDefinitionInput([Agent("plan", Refiner, ItemKinds.Planning, "Plan {target}")], []);
        var flow = await SaveFlowAsync("Plans a task", definition);

        var (forTask, _) = await RunAsync(flow.Id, TaskTarget("FT-70411-105"));
        var (forNewTask, _) = await RunAsync(flow.Id, NewTaskTarget("Write the report", "Describe the report"));
        var claimed = Assert.Single(await TasksOfAsync(forTask.Id));
        var created = Assert.Single(await TasksOfAsync(forNewTask.Id));

        Assert.Equal(("running", "FT-70411-105", ItemKinds.Planning, (int?)null), (forTask.Status, claimed.Id, claimed.Kind, claimed.PbiId));
        Assert.Equal(("running", ItemKinds.Planning, (int?)null), (forNewTask.Status, created.Kind, created.PbiId));
        Assert.Matches("^DT-[0-9]+$", created.Id);

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{forTask.Id}/cancel").Receive<FlowExecutionView>();
        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{forNewTask.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_run_without_a_PBI_is_accepted_for_refinement_and_test_nodes()
    {
        await SeedTaskAsync("FT-70411-107", pbiId: null);

        var definition = new FlowDefinitionInput([Agent("refine", Refiner, ItemKinds.Refinement, "Refine {target}"), Agent("check", Refiner, ItemKinds.Test, "Test {target}")], [Edge("e2", "refine", "check")]);
        var flow = await SaveFlowAsync("Refine and test a task", definition);

        var (execution, _) = await RunAsync(flow.Id, TaskTarget("FT-70411-107"));
        var refinement = Assert.Single(await TasksOfAsync(execution.Id));

        Assert.Equal("running", execution.Status);
        Assert.Equal(("FT-70411-107", $"agent:{Refiner}", ItemKinds.Refinement, (int?)null), (refinement.Id, refinement.Assignee, refinement.Kind, refinement.PbiId));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // The run config the flow sets on each node's task (PowerLoom Flow, I2; node calls, user decision 2026-11-08): approval
    // (the node's own, else the flow's, else ask), the node's required and optional calls and the kinds it may hand back to
    // (they replace its agent's canAssign), and the calls it must make itself. The engine's own task is a start node's.
    [Fact]
    public async Task The_start_nodes_task_carries_the_run_config_the_flow_sets_for_it()
    {
        var flow = await SaveFlowAsync("Run config", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        Assert.Equal(("ask", Building, Building), RunConfigOf(plan));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // Approval belongs to the flow (user decision 2026-11-09, replacing the one that moved it to the task): every execution of it,
    // by hand or by a trigger, uses the flow's own mode, ask by default, whatever the task's run config, the saved definition's
    // old approval or its nodes hold. It is the definition copy's only one.
    [Fact]
    public async Task A_runs_approval_is_the_flows_for_a_task_a_new_task_and_a_PBI_alike_and_replaces_the_saved_ones_in_its_definition_copy()
    {
        var saved = Linear(Builder) with { Approval = "auto" };
        var definition = saved with { Nodes = saved.Nodes.Select(node => node with { Approval = "ask" }).ToList() };
        var asking = await SaveFlowAsync("Run approval ask", definition);
        var automatic = await SaveFlowAsync("Run approval auto", definition, "auto");

        await SeedTaskAsync("FT-70411-109");
        await SetRunConfigAsync("FT-70411-109", """{"approval":"auto"}""");
        await SeedTaskAsync("FT-70411-110");

        var task = await RunAndCancelAsync(asking.Id, TaskTarget("FT-70411-109"));
        var pbi = await RunAndCancelAsync(asking.Id, PbiTarget());
        var newTask = NewTaskTarget("Write the report", "Describe the report");
        var created = await RunAndCancelAsync(asking.Id, newTask with { Target = newTask.Target with { Approval = "auto" } });
        var autoTask = await RunAndCancelAsync(automatic.Id, TaskTarget("FT-70411-110"));
        var autoPbi = await RunAndCancelAsync(automatic.Id, PbiTarget());

        Assert.Equal(("ask", "auto"), (asking.Approval, automatic.Approval));
        Assert.All(new[] { task, pbi, created }, execution => Assert.Equal("ask", execution.Definition.Approval));
        Assert.All(new[] { autoTask, autoPbi }, execution => Assert.Equal("auto", execution.Definition.Approval));
        Assert.All(new[] { task, pbi, created, autoTask, autoPbi }, execution => Assert.All(execution.Definition.Nodes, node => Assert.Null(node.Approval)));
        Assert.Equal(("ask", Building, Building), RunConfigOf(Assert.Single(await TasksOfAsync(task.Id))));
        Assert.Equal(("ask", Building, Building), RunConfigOf(Assert.Single(await TasksOfAsync(pbi.Id))));
        Assert.Equal(("ask", Building, Building), RunConfigOf(Assert.Single(await TasksOfAsync(created.Id))));
        Assert.Equal(("auto", Building, Building), RunConfigOf(Assert.Single(await TasksOfAsync(autoTask.Id))));
        Assert.Equal(("auto", Building, Building), RunConfigOf(Assert.Single(await TasksOfAsync(autoPbi.Id))));
        Assert.Contains("Run config approval \"maybe\" isn't \"ask\" or \"auto\".", await RefusedAsync(asking.Id, newTask with { Target = newTask.Target with { Approval = "maybe" } }, 400));
    }

    // Approval ask is the user's setting (decision 2026-11-07), held by the code: packages/agents flowCalls puts the review the
    // sender handed to a person into the dependsOn of the task its hand-off makes, whatever depends_on the agent set. These
    // check what the backend does with a task so made: it is held behind the review until it is approved, and a task made
    // under auto (no review, so no dependency) starts at once.
    [Fact]
    public async Task A_task_made_behind_an_approval_review_is_held_until_it_is_approved_and_one_made_under_auto_starts_at_once()
    {
        const string approved = "### 1. Review the plan and decide\n\napprove\n\n### 2. Check the facts and assumptions it rests on\n\nok";

        var flow = await SaveFlowAsync("Held behind review", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));
        var review = await SeedReviewAsync(plan, ItemStatus.Open);

        await EndTaskAsync(plan.Id, ItemStatus.Done, Builder);

        var behindReview = await HandOffAsync(execution.Id, plan, "build", Building, Builder, review);
        var underAuto = await HandOffAsync(execution.Id, plan, "review", Reviewing, Builder);

        Assert.Equal([review], await OpenDependenciesAsync(behindReview));
        Assert.Empty(await OpenDependenciesAsync(underAuto));

        await CloseAsync(review, ItemStatus.Done, approved);

        Assert.Empty(await OpenDependenciesAsync(behindReview));
        Assert.Empty(await RefusalsOfAsync(behindReview.Id));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // A review that asked for changes: the implementation task reads it itself (readsReview, set on the node's task) so its
    // agent hands the changes back to planning; another kind's task stays refused.
    [Fact]
    public async Task A_rejected_review_reaches_the_implementation_task_so_it_hands_back_and_still_refuses_another_kind()
    {
        const string changes = "### 1. Review the plan and decide\n\nchanges: archive after 30 days\n\n### 2. Check the facts and assumptions it rests on\n\nok";

        var flow = await SaveFlowAsync("Rejected review", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));
        var review = await SeedReviewAsync(plan, ItemStatus.Open);

        await EndTaskAsync(plan.Id, ItemStatus.Done, Builder);

        var implementation = await HandOffAsync(execution.Id, plan, "build", Implementing, Builder, review, readsReview: true);
        var other = await HandOffAsync(execution.Id, plan, "review", Reviewing, Builder, review);

        await CloseAsync(review, ItemStatus.Done, changes);

        Assert.Empty(await OpenDependenciesAsync(implementation));
        Assert.Empty(await RefusalsOfAsync(implementation.Id));
        Assert.Equal([$"{review} asked for changes: changes: archive after 30 days"], await RefusalsOfAsync(other.Id));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // FX-043: a person's reject of the question a task asked (gate answer) lets the task go on without the answer; before, the
    // dispatcher blocked it with "was dismissed without an answer" and the execution sat in Needs you.
    [Fact]
    public async Task A_task_waiting_for_an_answer_stays_open_and_startable_when_its_question_is_rejected()
    {
        var flow = await SaveFlowAsync("Rejected question", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));
        var question = await SeedQuestionAsync(plan);

        await EndTaskAsync(plan.Id, ItemStatus.Done, Builder);

        var asker = await HandOffAsync(execution.Id, plan, "build", Building, Builder, question);

        Assert.Equal([question], await OpenDependenciesAsync(asker));

        await CloseAsync(question, ItemStatus.Dismissed, "not needed");

        Assert.Empty(await OpenDependenciesAsync(asker));
        Assert.Empty(await RefusalsOfAsync(asker.Id));
        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(asker.Id)).Status);

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_start_node_of_the_implement_kind_reads_its_review_and_another_kind_does_not()
    {
        var implementing = new FlowDefinitionInput([Agent("build", Builder, Implementing, "Build {target}"), Agent("plan", Builder, Planning, "Plan {target}")], []);
        var flow = await SaveFlowAsync("Run config implement", implementing);
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var tasks = await TasksOfAsync(execution.Id);
        var build = Assert.Single(tasks, task => NodeOf(task) == "build");
        var plan = Assert.Single(tasks, task => NodeOf(task) == "plan");

        Assert.True(JsonDocument.Parse(build.Data!).RootElement.GetProperty("readsReview").GetBoolean());
        Assert.False(JsonDocument.Parse(plan.Data!).RootElement.TryGetProperty("readsReview", out _));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_task_target_takes_the_flows_approval_and_the_rest_of_the_first_nodes_run_config_over_its_own()
    {
        const string target = "FT-70411-108";

        await SeedTaskAsync(target, "Write the report", "Describe the report");
        await SetRunConfigAsync(target, """{"approval":"auto","createTasks":["anything"],"nextStep":"agent"}""");

        var flow = await SaveFlowAsync("Run config claimed", Linear(Builder));
        var (execution, _) = await RunAsync(flow.Id, TaskTarget(target));
        var task = Assert.Single(await TasksOfAsync(execution.Id));

        Assert.Equal(("ask", Building, Building), RunConfigOf(task));
        Assert.False(JsonDocument.Parse(task.Data!).RootElement.GetProperty("runConfig").TryGetProperty("nextStep", out _));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // Stage 3b tracer: an orchestrated flow whose only node is its entry (no worker it may call yet) is saved, runs on a task and finishes
    // when the entry's task closes. The stored definition and the execution's snapshot keep the kind and the entry.
    [Fact]
    public async Task An_orchestrated_flow_with_only_its_entry_runs_that_task_and_finishes_when_it_closes()
    {
        const string target = "FT-70411-301";

        await SeedTaskAsync(target, "Coordinate the report", "Describe the report");

        var flow = await SaveFlowAsync("Coordinate alone", Orchestrated([Entry(Agent("coordinate", Builder, Planning, "Coordinate {target}"))], []));
        var stored = await StoredDefinitionAsync(flow.Id);
        var (execution, _) = await RunAsync(flow.Id, TaskTarget(target));
        var task = Assert.Single(await TasksOfAsync(execution.Id));

        Assert.Equal((FlowKinds.Orchestrated, (bool?)true), (flow.Definition.Kind, flow.Definition.Nodes[0].Entry));
        Assert.Contains("\"kind\": \"orchestrated\"", stored);
        Assert.Equal((FlowKinds.Orchestrated, (bool?)true), (execution.Definition.Kind, execution.Definition.Nodes[0].Entry));
        Assert.Equal((target, "coordinate", $"agent:{Builder}", ItemStatus.Open), (task.Id, NodeOf(task), task.Assignee, task.Status));
        Assert.Equal([("coordinate", (string?)target)], execution.Steps.Select(step => (step.NodeId, step.ItemId)));

        await EndTaskAsync(target, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        var finished = await LoadExecutionAsync(execution.Id);

        Assert.Equal(("done", (string?)null), (finished.Status, finished.Error));
        Assert.Single(await TasksOfAsync(execution.Id));
    }

    // A worker is a permission, not a step: it is skipped while the execution runs and the execution is done once the entry's task closes,
    // although the worker was never called.
    [Fact]
    public async Task An_orchestrated_execution_waits_for_no_worker_and_finishes_when_the_entry_closes()
    {
        const string target = "FT-70411-302";

        await SeedTaskAsync(target, "Coordinate the check", "Check the report");

        var flow = await SaveFlowAsync("Coordinate a check", Orchestrated([Entry(Agent("coordinate", Builder, Planning, "Coordinate {target}")), Agent("review", Builder, Reviewing)], [Edge("e1", "coordinate", "review")]));
        var (execution, _) = await RunAsync(flow.Id, TaskTarget(target));

        Assert.Equal([("coordinate", (string?)target), ("review", null)], execution.Steps.Select(step => (step.NodeId, step.ItemId)));
        Assert.Equal("skipped", execution.Steps[1].Status);

        await EndTaskAsync(target, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);
    }

    // The entry settles waiting for the task it called a worker with. A person's cancel of that task leaves the execution running,
    // releases the entry to run again and, once the entry ends, lets the execution finish.
    [Fact]
    public async Task A_cancelled_worker_task_cancels_no_orchestrated_execution_and_wakes_the_entry_that_waits_for_it()
    {
        const string target = "FT-70411-303";
        const string worker = "XT-70411-303";

        await SeedTaskAsync(target, "Coordinate the review", "Check the report");

        var flow = await SaveFlowAsync("Coordinate a review", Orchestrated([Entry(Agent("coordinate", Builder, Planning, "Coordinate {target}")), Agent("review", Builder, Reviewing)], [Edge("e1", "coordinate", "review")]));
        var (execution, _) = await RunAsync(flow.Id, TaskTarget(target));

        await SeedWorkerTaskAsync(worker, execution.Id, "review", ItemStatus.Blocked);
        await SettleWaitingAsync(target, worker);

        Assert.Equal("running", (await AdvanceAsync(execution.Id)).Status);
        Assert.Equal([worker], await OpenDependenciesAsync(target));

        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ => await host.Host.PostJson(new CloseRequest(AdoId, CloseDecision.Cancel, "Cancelled by the user", false), $"/api/items/{worker}/close").Receive<ClosedItem>()));

        Assert.Equal("running", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Equal(ItemStatus.Cancelled, (await LoadTaskAsync(worker)).Status);
        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(target)).Status);
        Assert.Empty(await OpenDependenciesAsync(target));
        Assert.Contains(session.Executed.MessagesOf<DispatchAgent>(), message => message.AgentId == Builder);

        await EndTaskAsync(target, ItemStatus.Done, Builder);
        await AdvanceAsync(execution.Id);

        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);
    }

    // The entry starts alone wherever it sits on the canvas. The same nodes in a flow saved without a kind start every node nothing leads
    // into, and there the entry marker means nothing.
    [Fact]
    public async Task An_orchestrated_flow_starts_only_its_entry_when_a_disconnected_node_comes_first()
    {
        List<FlowNodeInput> nodes = [Agent("scout", Builder, Reviewing), Entry(Agent("coordinate", Builder, Planning, "Coordinate {target}"))];
        var orchestrated = await SaveFlowAsync("Coordinate after a scout", Orchestrated(nodes, []));
        var withoutKind = await SaveFlowAsync("Scout and coordinate", new FlowDefinitionInput(nodes, []));
        var entryOnly = await RunAndCancelAsync(orchestrated.Id, PbiTarget());
        var everyStart = await RunAndCancelAsync(withoutKind.Id, PbiTarget());

        Assert.Equal(["coordinate"], (await TasksOfAsync(entryOnly.Id)).Select(NodeOf));
        Assert.Equal(["coordinate", "scout"], (await TasksOfAsync(everyStart.Id)).Select(NodeOf).Order());
    }

    // The entry may come last on the canvas, after the workers it may call and a node nothing connects to: it starts alone, later
    // advances start no worker, and the snapshot keeps the call settings an edge was saved with, writing none into the others. The
    // entry is a role any configured agent that handles its kind can take.
    [Fact]
    public async Task An_orchestrated_entry_last_on_the_canvas_starts_alone_and_later_advances_start_no_worker()
    {
        var definition = Orchestrated(
            [Agent("build", Builder, Building), Agent("review", Builder, Reviewing), Agent("scout", Builder, Reviewing), Entry(Agent("coordinate", Builder, Planning, "Coordinate {target}"))],
            [Edge("e1", "coordinate", "build", "optional") with { MaxCalls = 3, Mode = "task" }, Edge("e2", "coordinate", "review"), Edge("e3", "build", "review", "optional")]);
        var flow = await SaveFlowAsync("Coordinate last", definition);
        var (execution, _) = await RunAsync(flow.Id, PbiTarget());
        var entry = Assert.Single(await TasksOfAsync(execution.Id));

        await AdvanceAsync(execution.Id);
        await AdvanceAsync(execution.Id);

        Assert.Equal(("coordinate", $"agent:{Builder}"), (NodeOf(entry), entry.Assignee));
        Assert.Equal([entry.Id], (await TasksOfAsync(execution.Id)).Select(task => task.Id));
        Assert.Equal("running", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Equal([((int?)3, (string?)"task"), (null, null), (null, null)], execution.Definition.Edges.Select(edge => (edge.MaxCalls, edge.Mode)));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    // A flow saved as fixed runs as one saved without a kind always has: both start nodes of a fan-in start with the execution.
    [Fact]
    public async Task A_flow_saved_as_fixed_starts_every_start_node_like_one_saved_without_a_kind()
    {
        var omitted = await SaveFlowAsync("Fan in by default", FanIn());
        var explicitFixed = await SaveFlowAsync("Fan in as fixed", FanIn() with { Kind = FlowKinds.Fixed });
        var byDefault = await RunAndCancelAsync(omitted.Id, PbiTarget());
        var byName = await RunAndCancelAsync(explicitFixed.Id, PbiTarget());

        Assert.Equal(((string?)null, FlowKinds.Fixed), (omitted.Definition.Kind, explicitFixed.Definition.Kind));
        Assert.Equal(["a", "b"], (await TasksOfAsync(byDefault.Id)).Select(NodeOf).Order());
        Assert.Equal(["a", "b"], (await TasksOfAsync(byName.Id)).Select(NodeOf).Order());
    }

    // A running execution keeps the definition it started with: the flow saved again with another entry and other permissions (version
    // 2), then as a fixed flow (version 3), changes neither the running execution's snapshot nor what advancing it starts. An execution
    // started after those saves runs the last one.
    [Fact]
    public async Task Saving_an_orchestrated_flow_again_leaves_a_running_execution_on_its_snapshot_and_the_next_one_runs_the_new_version()
    {
        var first = Orchestrated(
            [Agent("build", Builder, Building), Agent("review", Builder, Reviewing), Entry(Agent("coordinate", Builder, Planning, "Coordinate {target}"))],
            [Edge("e1", "coordinate", "build", "optional") with { MaxCalls = 1, Mode = "live" }, Edge("e2", "coordinate", "review", "optional") with { MaxCalls = 7, Mode = "task" }]);
        var moved = Orchestrated(
            [Entry(Agent("build", Builder, Building)), Agent("review", Builder, Reviewing), Agent("coordinate", Builder, Planning, "Coordinate {target}")],
            [Edge("e3", "build", "review", "optional") with { MaxCalls = 2, Mode = "task" }]);
        var flow = await SaveFlowAsync("Coordinate, then edited", first);
        var (running, _) = await RunAsync(flow.Id, PbiTarget());
        var entry = Assert.Single(await TasksOfAsync(running.Id));
        var edited = await host.Host.PutJson(new FlowInput(flow.Id, PowerLoomHost.Vault, "Coordinate, then edited", moved), "/api/flows").Receive<SavedFlow>();
        var refixed = await host.Host.PutJson(new FlowInput(flow.Id, PowerLoomHost.Vault, "Coordinate, then edited", FanIn()), "/api/flows").Receive<SavedFlow>();

        await AdvanceAsync(running.Id);

        var stillRunning = await TasksOfAsync(running.Id);
        var cancelled = await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{running.Id}/cancel").Receive<FlowExecutionView>();
        var next = await RunAndCancelAsync(flow.Id, PbiTarget());

        Assert.Equal((2, 3), (edited!.Version, refixed!.Version));
        Assert.Equal("coordinate", NodeOf(entry));
        Assert.Equal([entry.Id], stillRunning.Select(task => task.Id));
        Assert.Equal((1, FlowKinds.Orchestrated), (cancelled!.FlowVersion, cancelled.Definition.Kind));
        Assert.Equal(["coordinate"], EntriesOf(cancelled.Definition));
        Assert.Equal(EdgesOf(first), EdgesOf(cancelled.Definition));
        Assert.Equal((3, (string?)null), (next.FlowVersion, next.Definition.Kind));
        Assert.Equal(["a", "b"], (await TasksOfAsync(next.Id)).Select(NodeOf).Order());
    }

    private async Task<List<string>> OpenDependenciesAsync(LocalItem task)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await TaskDependencies.OpenDependenciesAsync(db, await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == task.Id), CancellationToken.None);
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

    // A review the sender's agent handed to a person: the person's task, in the execution, and the gated hand-off.
    private async Task<string> SeedReviewAsync(LocalItem from, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var id = $"HT-{from.Id}-{Guid.NewGuid():N}"[..24];
        var data = JsonSerializer.Serialize(new { flowNodeId = FlowTaskData.NodeIdOf(from.Data) });

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Human, PbiId = from.PbiId, Vault = PowerLoomHost.Vault, ParentId = from.Id, FlowExecutionId = from.FlowExecutionId, Title = "Review the plan", Status = status, Assignee = "human", Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();
        await db.Database.ExecuteSqlAsync($"insert into handoff (from_task_id, from_agent, to_kind, to_item_id, intent, gate, body) values ({from.Id}, {Builder}, 'human', {id}, 'review', 'approve', 'Review the plan.')");

        return id;
    }

    // A question the sender's agent handed to a person, with the answer gate its asker's task waits behind.
    private async Task<string> SeedQuestionAsync(LocalItem from)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var id = $"Q-{from.Id}-{Guid.NewGuid():N}"[..24];

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Question, PbiId = from.PbiId, Vault = PowerLoomHost.Vault, ParentId = from.Id, Title = "Which way?", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]" });
        await db.SaveChangesAsync();
        await db.Database.ExecuteSqlAsync($"insert into handoff (from_task_id, from_agent, to_kind, to_item_id, intent, gate, body) values ({from.Id}, {Builder}, 'question', {id}, 'ask', 'answer', 'Which way?')");

        return id;
    }

    private static (string?, string, string) RunConfigOf(LocalItem task)
    {
        using var data = JsonDocument.Parse(task.Data!);
        var config = data.RootElement.GetProperty("runConfig");

        return (config.GetProperty("approval").GetString(), KindsOf(config, "createTasks"), KindsOf(config, "mustHandOff"));
    }

    private static string KindsOf(JsonElement config, string name) => string.Join(",", config.GetProperty(name).EnumerateArray().Select(value => value.GetString()));

    private static List<string?> DependenciesOf(LocalItem task) => JsonDocument.Parse(task.Data!).RootElement.GetProperty("dependsOn").EnumerateArray().Select(value => value.GetString()).ToList();

    // What an agent's hand_off writes for the node it calls (packages/agents commitCreatedTasks): the node's own task, keyed
    // and marked, waiting for the sender, with the hand-off row that carries the sender's package.
    private async Task<LocalItem> HandOffAsync(string executionId, LocalItem from, string nodeId, string kind, string agent, string? behindReview = null, bool readsReview = false)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var id = $"XT-{from.Id}-{Guid.NewGuid():N}"[..24];
        var data = new Dictionary<string, object?> { ["flowNodeId"] = nodeId, ["key"] = FlowTaskData.KeyOf(executionId, nodeId), ["dependsOn"] = behindReview is null ? new[] { from.Id } : new[] { from.Id, behindReview }, ["goal"] = "Continue" };

        if (readsReview)
            data["readsReview"] = true;

        var task = new LocalItem { Id = id, Kind = kind, PbiId = from.PbiId, Vault = PowerLoomHost.Vault, ParentId = from.Id, FlowExecutionId = executionId, Title = $"Hand-off to {nodeId}", Status = ItemStatus.Open, Assignee = $"agent:{agent}", Data = JsonSerializer.Serialize(data), HeldBy = "[]" };

        db.LocalItems.Add(task);
        await db.SaveChangesAsync();
        await InsertHandoffAsync(db, from, id);

        return task;
    }

    // A second predecessor's hand-off to a node that has its task: the task waits for the sender too.
    private async Task JoinAsync(LocalItem node, LocalItem from)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"update local_item set data = jsonb_set(data, '{{dependsOn}}', (data -> 'dependsOn') || to_jsonb({from.Id}::text)) where id = {node.Id}");
        await InsertHandoffAsync(db, from, node.Id);
    }

    private static Task InsertHandoffAsync(PowerLoomDbContext db, LocalItem from, string toItemId)
    {
        return db.Database.ExecuteSqlAsync($"insert into handoff (from_task_id, from_agent, to_kind, to_item_id, intent, gate, body) values ({from.Id}, {Builder}, 'agent', {toItemId}, 'continue', 'none', 'Continue with the result.')");
    }

    private async Task SetRunConfigAsync(string taskId, string runConfig)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync($"update local_item set data = data || jsonb_build_object('runConfig', {runConfig}::jsonb) where id = {taskId}");
    }

    // plan → build (required) → review (optional); the plan node must hand off to build, the engine creates only plan.
    private static FlowDefinitionInput Linear(string planner)
    {
        return new FlowDefinitionInput(
            [Agent("plan", planner, Planning, "Plan {target}"), Agent("build", Builder, Building), Agent("review", Builder, Reviewing)],
            [Edge("e2", "plan", "build"), Edge("e3", "build", "review", "optional")]);
    }

    // a → c, b → c (all required); a and b have nothing leading into them.
    private static FlowDefinitionInput FanIn()
    {
        return new FlowDefinitionInput(
            [Agent("a", Builder, Building), Agent("b", Builder, Building), Agent("c", Builder, Reviewing)],
            [Edge("e3", "a", "c"), Edge("e4", "b", "c")]);
    }

    private static FlowNodeInput Agent(string id, string agent, string kind, string title = "{kind} for {flow}") => new(id, "agent", agent, kind, title, 1, new FlowPosition(320, 80));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind = "required") => new(id, from, to, kind);

    private static FlowDefinitionInput Orchestrated(List<FlowNodeInput> nodes, List<FlowEdgeInput> edges) => new(nodes, edges, Kind: FlowKinds.Orchestrated);

    private static FlowNodeInput Entry(FlowNodeInput node) => node with { Entry = true };

    private static List<string> EntriesOf(FlowDefinitionInput definition) => definition.Nodes.Where(node => node.Entry == true).Select(node => node.Id).ToList();

    // Each edge with its settings, in the definition's order: what an orchestrated flow lets its entry call.
    private static List<(string, string, string, int?, string?)> EdgesOf(FlowDefinitionInput definition) => definition.Edges.Select(edge => (edge.Id, edge.From, edge.To, edge.MaxCalls, edge.Mode)).ToList();

    private static RunFlowInput PbiTarget() => new(PowerLoomHost.Vault, new FlowTargetInput("pbi", AdoId, null));

    private static RunFlowInput TaskTarget(string itemId) => new(PowerLoomHost.Vault, new FlowTargetInput("task", null, itemId));

    private static RunFlowInput NewTaskTarget(string title, string description, List<string>? repos = null) => new(PowerLoomHost.Vault, new FlowTargetInput("new-task", null, null, title, description, repos));

    private static string? Text(JsonElement element, string name) => element.GetProperty(name).GetString();

    private static string? NodeOf(LocalItem task) => FlowTaskData.NodeIdOf(task.Data);

    private static List<(string, string?, string, int, string, string)> Shaped(IEnumerable<FlowStepView> steps) => steps.Select(step => (step.NodeId, step.ItemId, step.Status, step.Runs, step.Agent, step.Kind)).ToList();

    private async Task<SavedFlow> SaveFlowAsync(string name, FlowDefinitionInput definition, string? approval = null)
    {
        return (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, definition, Approval: approval), "/api/flows").Receive<SavedFlow>())!;
    }

    // The run and everything it set off (the dispatch, the claim, the runner's start), tracked.
    private async Task<(FlowExecutionView Execution, ITrackedSession Session)> RunAsync(string flowId, RunFlowInput input)
    {
        FlowExecutionView? execution = null;
        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ => execution = FlowRunsOnPbi.IsPbiTarget(input) ? await FlowRunsOnPbi.RunAsync(host, flowId, input) : await host.Host.PostJson(input, $"/api/flows/{flowId}/run").Receive<FlowExecutionView>()));

        return (execution!, session);
    }

    // A PBI holds one active execution at a time (FlowTargetGuard): a test that starts several on the PBI ends each before the next.
    private async Task<FlowExecutionView> RunAndCancelAsync(string flowId, RunFlowInput input)
    {
        var (execution, _) = await RunAsync(flowId, input);

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();

        return execution;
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

    private async Task SeedTaskAsync(string id, string title = "The target task", string description = "Describe it", ItemStatus status = ItemStatus.Open, string assignee = "agent:*", int? pbiId = AdoId, string[]? repos = null, string kind = "planning", RunModel? runModel = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var fields = new Dictionary<string, object?> { ["createdBy"] = "user" };

        if (repos is not null)
            fields["repos"] = repos;

        if (runModel is not null)
            fields["runModel"] = RunModels.ToElement(runModel);

        var data = JsonSerializer.Serialize(fields);

        db.LocalItems.Add(new LocalItem { Id = id, Kind = kind, PbiId = pbiId, Vault = PowerLoomHost.Vault, Title = title, Body = description, Status = status, Assignee = assignee, Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    // Runs the flow and returns the task the engine created for the second start node (b), the other one next to the target.
    private async Task<LocalItem> OtherStartTaskOfAsync(SavedFlow flow, RunFlowInput target)
    {
        var (execution, _) = await RunAsync(flow.Id, target);
        var other = Assert.Single(await TasksOfAsync(execution.Id), task => NodeOf(task) == "b");

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();

        return other;
    }

    [Fact]
    public async Task A_new_task_on_a_PBI_is_not_held_by_the_one_per_PBI_rule_of_Management()
    {
        var flow = await SaveFlowAsync("Refine by hand", new FlowDefinitionInput([Agent("refine", Refiner, ItemKinds.Refinement, "Refine")], []));
        var (execution, _) = await RunAsync(flow.Id, new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("new-task", AdoId, null, "Refine it", "Details")));
        var refinement = await LoadTaskAsync(execution.ItemId!);

        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(OpenRefinement)).Status);
        Assert.Equal((ItemKinds.Refinement, AdoId, $"agent:{Refiner}"), (refinement.Kind, refinement.PbiId, refinement.Assignee));

        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_question_is_no_task_to_run_a_flow_for()
    {
        const string question = "Q-70411-901";

        await SeedTaskAsync(question, kind: ItemKinds.Question);

        var flow = await SaveFlowAsync("Not for questions", Linear(Builder));

        Assert.Contains($"{question} is a question, not a task", await RefusedAsync(flow.Id, TaskTarget(question), 400));
        Assert.Equal(0, await ExecutionCountAsync(flow.Id));
    }

    // An execution from before flows ran tasks only, with a PBI as its target, makes its start tasks on the PBI and finishes as it did.
    [Fact]
    public async Task An_execution_that_ran_on_a_PBI_still_makes_its_start_tasks_on_the_PBI()
    {
        const string legacy = "FX-LEGACY-901";

        var flow = await SaveFlowAsync("Legacy PBI run", Linear(Planner));

        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await db.Database.ExecuteSqlAsync($"INSERT INTO flow_execution (id, flow_id, flow_version, definition, vault, target_kind, pbi_id, status) SELECT {legacy}, id, version, definition, vault, 'pbi', {AdoId}, 'running' FROM flow WHERE id = {flow.Id}");
        }

        var advanced = await AdvanceAsync(legacy);
        var plan = await LoadTaskAsync(Assert.Single(advanced.CreatedTaskIds));

        Assert.Equal((AdoId, (string?)null, $"agent:{Planner}", $"{legacy}:plan"), (plan.PbiId, plan.ParentId, plan.Assignee, Text(JsonDocument.Parse(plan.Data!).RootElement, "key")));
    }

    private static List<string?> ReposOf(LocalItem task) => JsonDocument.Parse(task.Data!).RootElement.GetProperty("repos").EnumerateArray().Select(repo => repo.GetString()).ToList();

    private async Task<FlowAdvanceResult> AdvanceAsync(string executionId, bool fromTick = false)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<FlowAdvancer>().AdvanceAsync(executionId, CancellationToken.None, fromTick);
    }

    private async Task<bool> DispatchesBuilderAsync(string executionId, bool fromTick)
    {
        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => AdvanceAsync(executionId, fromTick));

        return session.Executed.MessagesOf<DispatchAgent>().Any(message => message.AgentId == Builder);
    }

    // The execution row stays in the shared database when the test ends, and a migration test rewrites every stored definition: a test that
    // breaks one puts it back.
    private async Task<string> ExecutionDefinitionAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.SqlQuery<string>($"select definition::text as \"Value\" from flow_execution where id = {executionId}").SingleAsync();
    }

    private async Task SetHeldByAsync(string taskId, string heldBy)
    {
        await ExecuteSqlAsync($"update local_item set held_by = {heldBy}::jsonb where id = {taskId}");
    }

    private async Task SetUpdatedAtAsync(string taskId, DateTime updatedAt)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.UpdatedAt, updatedAt));
    }

    private async Task ExecuteSqlAsync(FormattableString sql)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync(sql);
    }

    private async Task SeedWorkerTaskAsync(string id, string executionId, string nodeId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var data = JsonSerializer.Serialize(new { flowNodeId = nodeId });

        db.LocalItems.Add(new LocalItem { Id = id, Kind = Reviewing, PbiId = AdoId, FlowExecutionId = executionId, Vault = PowerLoomHost.Vault, Title = id, Status = status, Assignee = $"agent:{Builder}", Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private async Task SettleWaitingAsync(string taskId, string waitedFor)
    {
        long runId;

        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.InProgress));

            var run = new AgentRun { PbiId = AdoId, ItemId = taskId, Stage = "research", Outcome = RunOutcome.Running, StartedAt = DateTime.UtcNow };

            db.AgentRuns.Add(run);
            await db.SaveChangesAsync();
            runId = run.Id;
        }

        await host.Host.Scenario(scenario => scenario.Post.Json(new { kind = "wait", runId, ids = new[] { waitedFor } }).ToUrl($"/api/tasks/{taskId}/settle"));
    }

    private async Task<List<string>> OpenDependenciesAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId);

        return await TaskDependencies.OpenDependenciesAsync(db, task, CancellationToken.None);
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

    private async Task<string> StoredDefinitionAsync(string flowId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Flows.AsNoTracking().Where(row => row.Id == flowId).Select(row => row.Definition).SingleAsync();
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

    private async Task<string> CreateForFlowAsync(string flowId, string? model = null)
    {
        var request = new CreateTaskRequest(PowerLoomHost.Vault, "research", "Write the report", "Describe the report", null, null, null, FlowId: flowId, Model: model);
        var created = await host.Host.PostJson(request, "/api/tasks").Receive<CreatedTask>();

        return created!.Id;
    }

    // Every open task a person's run of the agent could start.
    private async Task<List<string>> OpenTaskIdsAsync(string agentId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await OpenAgentTasks.IdsAsync(db, agentId, [ItemKinds.Research], DateTime.MinValue, explicitRun: true, CancellationToken.None);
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
