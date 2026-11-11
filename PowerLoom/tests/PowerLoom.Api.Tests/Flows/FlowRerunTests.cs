using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Flows;

// Re-run and start over (user decisions 2026-11-11): a failed or cancelled execution reopens its stopped steps and goes back
// to running, a done one reopens the steps named, and a start over is a new execution (a task target is copied). Both agents
// are disabled, so the tasks stay open and the tests end and hand them off themselves, as the runner would.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowRerunTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Planner = "flow-rerun-planner";
    private const string Builder = "flow-rerun-builder";
    private const string Designer = "flow-rerun-designer";
    private const string Planning = "flow-rerun-planning";
    private const string Building = "flow-rerun-building";
    private const string Reviewing = "flow-rerun-review";
    private const string OtherVault = "some-other-vault";
    private const int AdoId = 70412;

    private readonly FlowTestAdo _ado = new();

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedAgentAsync(db, Planner, [Planning]);
        await SeedAgentAsync(db, Builder, [Planning, Building, Reviewing]);
        await SeedAgentAsync(db, Designer, ["design"]);
        await _ado.EnableAsync(db);

        if (!await db.WorkItems.AnyAsync(row => row.AdoId == AdoId))
            db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Flow re-run PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.FlowExecutions.Where(execution => execution.Status == FlowStatuses.Running).ExecuteUpdateAsync(set => set.SetProperty(execution => execution.Status, FlowStatuses.Cancelled));
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id IN ({Planner}, {Builder}, {Designer})");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task A_failed_execution_reruns_its_cancelled_step_and_settles_done_when_the_steps_finish()
    {
        var flow = await SaveFlowAsync("Rerun failed", Linear());
        var execution = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await SetStatusAsync(plan.Id, ItemStatus.Cancelled);
        await AdvanceAsync(execution.Id);

        var failed = await LoadExecutionAsync(execution.Id);

        Assert.Equal(("failed", true), (failed.Status, failed.FinishedAt is not null));

        var rerun = await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault));
        var reopened = await LoadTaskAsync(plan.Id);
        var row = await LoadExecutionAsync(execution.Id);

        Assert.Equal(("running", ItemStatus.Open, false, "human"), (rerun.Status, reopened.Status, reopened.StartOver, await LastStatusActorAsync(plan.Id)));
        Assert.Equal(("running", (string?)null, (DateTime?)null), (row.Status, row.Error, row.FinishedAt));
        Assert.Equal([("", "running", "flow"), ("running", "failed", "flow"), ("failed", "running", "human")], await ExecutionHistoryAsync(execution.Id));
        Assert.Equal([("plan", plan.Id, "open"), ("build", null, "pending"), ("review", null, "pending")], rerun.Steps.Select(step => (step.NodeId, step.ItemId, step.Status)));

        await EndTaskAsync(plan.Id, ItemStatus.Done);

        var build = await HandOffAsync(execution.Id, plan, "build", Building);

        await AdvanceAsync(execution.Id);

        Assert.Equal("running", (await LoadExecutionAsync(execution.Id)).Status);

        await EndTaskAsync(build.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        var finished = await LoadExecutionAsync(execution.Id);

        Assert.Equal(("done", (string?)null, true), (finished.Status, finished.Error, finished.FinishedAt is not null));
    }

    [Fact]
    public async Task A_failed_execution_also_reopens_a_step_that_failed_a_run_and_can_start_the_steps_over()
    {
        var flow = await SaveFlowAsync("Rerun blocked", FanIn());
        var execution = await RunAsync(flow.Id, PbiTarget());
        var tasks = await TasksOfAsync(execution.Id);
        var a = Assert.Single(tasks, task => NodeOf(task) == "a");
        var b = Assert.Single(tasks, task => NodeOf(task) == "b");

        await SetStatusAsync(a.Id, ItemStatus.Cancelled);
        await SetFailedRunAsync(b.Id);
        await AdvanceAsync(execution.Id);
        await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault, StartOver: true));

        var reopenedA = await LoadTaskAsync(a.Id);
        var reopenedB = await LoadTaskAsync(b.Id);

        Assert.Equal((ItemStatus.Open, true, 0), (reopenedA.Status, reopenedA.StartOver, reopenedA.Attempts));
        Assert.Equal((ItemStatus.Open, true, 0, "[]"), (reopenedB.Status, reopenedB.StartOver, reopenedB.Attempts, reopenedB.HeldBy));
    }

    [Fact]
    public async Task A_cancelled_execution_reruns_only_what_the_cancel_stopped_and_its_done_steps_stay_done()
    {
        var flow = await SaveFlowAsync("Rerun cancelled", Linear());
        var execution = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await EndTaskAsync(plan.Id, ItemStatus.Done);

        var build = await HandOffAsync(execution.Id, plan, "build", Building);

        await AdvanceAsync(execution.Id);
        await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/cancel", new { });

        Assert.Equal((ItemStatus.Done, ItemStatus.Cancelled), ((await LoadTaskAsync(plan.Id)).Status, (await LoadTaskAsync(build.Id)).Status));

        var historyBefore = await ItemHistoryCountAsync(plan.Id);
        var rerun = await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault, StartOver: true));
        var reopened = await LoadTaskAsync(build.Id);

        Assert.Equal("running", rerun.Status);
        Assert.Equal([("plan", plan.Id, "done"), ("build", build.Id, "open"), ("review", null, "pending")], rerun.Steps.Select(step => (step.NodeId, step.ItemId, step.Status)));
        Assert.Equal(historyBefore, await ItemHistoryCountAsync(plan.Id));
        Assert.Equal((true, "[]"), (reopened.StartOver, reopened.HeldBy));
        Assert.Equal([("", "running", "flow"), ("running", "cancelled", "human"), ("cancelled", "running", "human")], await ExecutionHistoryAsync(execution.Id));

        await EndTaskAsync(build.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);

        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Url($"/api/flows/{flow.Id}");
            scenario.StatusCodeShouldBeOk();
        });

        Assert.Empty(await ExecutionHistoryAsync(execution.Id));
    }

    [Fact]
    public async Task A_done_execution_reopens_only_the_steps_named_and_refuses_none_or_a_step_it_cannot_reopen()
    {
        var flow = await SaveFlowAsync("Rerun done", Linear());
        var execution = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await EndTaskAsync(plan.Id, ItemStatus.Done);

        var build = await HandOffAsync(execution.Id, plan, "build", Building);

        await EndTaskAsync(build.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Equal([("", "running", "flow"), ("running", "done", "flow")], await ExecutionHistoryAsync(execution.Id));

        var url = $"/api/flow-executions/{execution.Id}/rerun";

        Assert.Contains("name the steps to re-run", await RefusedAsync(url, new RerunFlowExecutionInput(PowerLoomHost.Vault, []), 400));
        Assert.Contains("name the steps to re-run", await RefusedAsync(url, new RerunFlowExecutionInput(PowerLoomHost.Vault), 400));
        Assert.Contains("no step \"gone\"", await RefusedAsync(url, new RerunFlowExecutionInput(PowerLoomHost.Vault, ["gone"]), 400));
        Assert.Contains("no task to re-run", await RefusedAsync(url, new RerunFlowExecutionInput(PowerLoomHost.Vault, ["review"]), 409));
        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Empty(await ReRunsOfAsync(execution.Id));

        var rerun = await PostAsync<FlowExecutionView>(url, new RerunFlowExecutionInput(PowerLoomHost.Vault, ["build"]));

        Assert.Equal("running", rerun.Status);
        Assert.Equal([("plan", plan.Id, "done"), ("build", build.Id, "open"), ("review", null, "pending")], rerun.Steps.Select(step => (step.NodeId, step.ItemId, step.Status)));
        Assert.Equal([("done", "running", "human")], await ReRunsOfAsync(execution.Id));
        Assert.Contains("is running", await RefusedAsync(url, new RerunFlowExecutionInput(PowerLoomHost.Vault, ["build"]), 409));

        await EndTaskAsync(build.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);
    }

    [Fact]
    public async Task A_failed_execution_takes_no_steps_and_one_with_a_deleted_task_cannot_be_re_run()
    {
        var flow = await SaveFlowAsync("Rerun refused", Linear());
        var execution = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await SetStatusAsync(plan.Id, ItemStatus.Deleted);
        await AdvanceAsync(execution.Id);

        var url = $"/api/flow-executions/{execution.Id}/rerun";

        Assert.Contains("nodeIds is for a done execution only", await RefusedAsync(url, new RerunFlowExecutionInput(PowerLoomHost.Vault, ["plan"]), 400));
        Assert.Contains("is deleted and can't be reopened", await RefusedAsync(url, new RerunFlowExecutionInput(PowerLoomHost.Vault), 409));
        Assert.Equal("failed", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Empty(await ReRunsOfAsync(execution.Id));
    }

    [Fact]
    public async Task Two_re_runs_at_once_have_one_winner_and_the_other_is_told_it_changed()
    {
        var flow = await SaveFlowAsync("Rerun twice", Linear());
        var execution = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await SetStatusAsync(plan.Id, ItemStatus.Cancelled);
        await AdvanceAsync(execution.Id);

        var results = await Task.WhenAll(RerunInScopeAsync(execution.Id), RerunInScopeAsync(execution.Id));

        Assert.Single(results, result => result.Ok);

        var refused = Assert.Single(results, result => !result.Ok);

        Assert.Equal(409, refused.Problem!.Status);
        Assert.Single(await ReRunsOfAsync(execution.Id));
        Assert.Equal(1, await ItemHistoryCountToAsync(plan.Id, "open"));
        Assert.Equal("running", (await LoadExecutionAsync(execution.Id)).Status);
    }

    [Fact]
    public async Task A_re_run_and_a_start_over_check_the_vault_of_the_execution()
    {
        var flow = await SaveFlowAsync("Rerun vault", Linear());
        var execution = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await SetStatusAsync(plan.Id, ItemStatus.Cancelled);
        await AdvanceAsync(execution.Id);

        var executions = await ExecutionCountAsync(flow.Id);

        Assert.Contains($"isn't in vault {OtherVault}", await RefusedAsync($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(OtherVault), 404));
        Assert.Contains($"isn't in vault {OtherVault}", await RefusedAsync($"/api/flow-executions/{execution.Id}/start-over", new StartOverFlowInput(OtherVault, true), 404));
        Assert.Equal(("failed", executions), ((await LoadExecutionAsync(execution.Id)).Status, await ExecutionCountAsync(flow.Id)));
        Assert.Empty(await ReRunsOfAsync(execution.Id));
    }

    [Fact]
    public async Task Start_over_on_a_task_target_copies_the_task_links_it_and_gives_the_copy_to_the_flows_first_agent()
    {
        const string original = "FT-70412-001";

        await SeedTaskAsync(original, "Write the report", "Describe the report", ["Sample Repo"]);

        var flow = await SaveFlowAsync("Start over task", Linear());
        var first = await RunAsync(flow.Id, new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("task", null, original)));
        var url = $"/api/flow-executions/{first.Id}/start-over";

        Assert.Contains("is running; starting over cancels it first", await RefusedAsync(url, new StartOverFlowInput(PowerLoomHost.Vault), 409));
        Assert.Equal(("running", 1), ((await LoadExecutionAsync(first.Id)).Status, await ExecutionCountAsync(flow.Id)));

        var changed = await SaveFlowAsync("Start over task v2", Linear(), flow.Id);
        var second = await PostAsync<FlowExecutionView>(url, new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));
        var copy = await LoadTaskAsync(second.ItemId!);
        var data = JsonDocument.Parse(copy.Data!).RootElement;
        var target = await LoadTaskAsync(original);

        Assert.NotEqual(first.Id, second.Id);
        Assert.Equal(("running", changed.Version, "task", flow.Id, first.Id), (second.Status, second.FlowVersion, second.TargetKind, second.FlowId, second.StartedOverFrom));
        Assert.Equal(("cancelled", ItemStatus.Cancelled, first.Id), ((await LoadExecutionAsync(first.Id)).Status, target.Status, PowerLoom.Domain.Tasks.FlowTasks.ExecutionIdOf(target.Data)));
        Assert.NotEqual(original, copy.Id);
        Assert.Equal(("Write the report", "Describe the report", $"agent:{Planner}", Planning, (int?)AdoId), (copy.Title, copy.Body, copy.Assignee, copy.Kind, copy.PbiId));
        Assert.Equal((first.Id, second.Id, $"{second.Id}:plan", false), (Text(data, "startedOverFrom"), Text(data, "flowExecutionId"), Text(data, "key"), data.TryGetProperty("doneWhen", out _)));
        Assert.Equal([("plan", copy.Id, "open"), ("build", null, "pending"), ("review", null, "pending")], second.Steps.Select(step => (step.NodeId, step.ItemId, step.Status)));
    }

    [Fact]
    public async Task Start_over_of_a_run_on_a_PBI_copies_its_first_task_on_the_PBI_with_the_flows_current_version_and_approval_in_any_state()
    {
        var flow = await SaveFlowAsync("Start over PBI", Linear(), approval: "ask");
        var first = await RunAsync(flow.Id, PbiTarget());

        await PostAsync<FlowExecutionView>($"/api/flow-executions/{first.Id}/cancel", new { });
        await SaveFlowAsync("Start over PBI", Linear(), flow.Id, "auto");

        var second = await PostAsync<FlowExecutionView>($"/api/flow-executions/{first.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault));
        var task = Assert.Single(await TasksOfAsync(second.Id));

        Assert.NotEqual(first.Id, second.Id);
        Assert.NotEqual(first.ItemId, second.ItemId);
        Assert.Equal(("task", (int?)null, task.Id, 2, "auto", first.Id), (second.TargetKind, second.PbiId, second.ItemId, second.FlowVersion, second.Definition.Approval, second.StartedOverFrom));
        Assert.Equal(($"{second.Id}:plan", ItemStatus.Open, (int?)AdoId), (KeyOf(task), task.Status, task.PbiId));
        Assert.Equal("cancelled", (await LoadExecutionAsync(first.Id)).Status);
    }

    // An execution from before flows ran tasks only has a PBI as its target and no target task.
    [Fact]
    public async Task Start_over_of_an_execution_that_ran_on_a_PBI_makes_its_first_task_on_the_PBI_and_carries_the_event_text()
    {
        await SeedBugAsync(70413, "Crash on save", "Steps: save twice");

        var flow = await SaveFlowAsync("Start over legacy", Linear());
        var first = await FlowRunsOnPbi.RunAsync(host, flow.Id, PbiTarget(), FlowTriggers.NewBug, [new SyncTriggerBug(70413, "Crash on save", "Steps: save twice")]);

        await MakeALegacyPbiExecutionAsync(first.Id);

        var second = await PostAsync<FlowExecutionView>($"/api/flow-executions/{first.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));
        var task = await LoadTaskAsync(second.ItemId!);

        Assert.Equal(("task", first.Id, (int?)AdoId, "Plan PBI-70412"), (second.TargetKind, second.StartedOverFrom, task.PbiId, task.Title));
        Assert.Contains("New bug(s) under PBI-70412:", task.Body);
        Assert.Contains("Bug 70413: Crash on save\nSteps: save twice", task.Body);
    }

    [Fact]
    public async Task A_start_over_ends_the_old_execution_cancels_its_waiting_tasks_stops_its_running_step_and_records_where_it_came_from()
    {
        var flow = await SaveFlowAsync("Start over ends", FanIn());
        var first = await RunAsync(flow.Id, PbiTarget());
        var tasks = await TasksOfAsync(first.Id);
        var running = Assert.Single(tasks, task => NodeOf(task) == "a");
        var blocked = Assert.Single(tasks, task => NodeOf(task) == "b");
        var runner = host.Host.Services.GetRequiredService<Probes.FakeRunnerClient>();

        await SetStatusAsync(running.Id, ItemStatus.InProgress);
        await SetStatusAsync(blocked.Id, ItemStatus.Blocked);
        runner.Stops.Clear();

        var second = await PostAsync<FlowExecutionView>($"/api/flow-executions/{first.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));
        var row = await LoadExecutionAsync(second.Id);

        Assert.Equal(("cancelled", ItemStatus.InProgress, ItemStatus.Cancelled), ((await LoadExecutionAsync(first.Id)).Status, (await LoadTaskAsync(running.Id)).Status, (await LoadTaskAsync(blocked.Id)).Status));
        Assert.Equal([running.Id], runner.Stops);
        Assert.Equal([("", "running", "flow"), ("running", "cancelled", "human")], await ExecutionHistoryAsync(first.Id));
        Assert.Equal((first.Id, (long?)null, first.Id), (second.StartedOverFrom, row.TriggerEventId, row.StartedOverFrom));
    }

    [Fact]
    public async Task A_start_over_of_a_failed_execution_cancels_the_step_that_is_still_waiting()
    {
        var flow = await SaveFlowAsync("Start over failed", FanIn());
        var first = await RunAsync(flow.Id, PbiTarget());
        var tasks = await TasksOfAsync(first.Id);
        var cancelled = Assert.Single(tasks, task => NodeOf(task) == "a");
        var waiting = Assert.Single(tasks, task => NodeOf(task) == "b");

        await SetStatusAsync(cancelled.Id, ItemStatus.Cancelled);
        await AdvanceAsync(first.Id);
        await PostAsync<FlowExecutionView>($"/api/flow-executions/{first.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault));

        Assert.Equal(("cancelled", ItemStatus.Cancelled), ((await LoadExecutionAsync(first.Id)).Status, (await LoadTaskAsync(waiting.Id)).Status));
    }

    [Fact]
    public async Task A_start_over_takes_over_the_bugs_lists_them_and_carries_the_event_text_without_the_event()
    {
        await SeedBugAsync(70413, "Crash on save", "Steps: save twice");

        var flow = await SaveFlowAsync("Start over bugs", Linear());
        var first = await FlowRunsOnPbi.RunAsync(host, flow.Id, PbiTarget(), FlowTriggers.NewBug, [new SyncTriggerBug(70413, "Crash on save", "Steps: save twice")]);

        await MarkBugHandledAsync(70413, first.Id);

        var second = await PostAsync<FlowExecutionView>($"/api/flow-executions/{first.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));
        var plan = Assert.Single(await TasksOfAsync(second.Id));

        Assert.Equal(((long?)null, first.Id, second.Id), ((await LoadExecutionAsync(second.Id)).TriggerEventId, (await LoadExecutionAsync(second.Id)).StartedOverFrom, await BugHandlerAsync(70413)));
        Assert.Contains("New bug(s) under PBI-70412:", plan.Body);
        Assert.Contains("Bugs found by an earlier execution, now handled by this one:", plan.Body);
        Assert.Contains("Bug 70413: Crash on save\nSteps: save twice", plan.Body);
    }

    [Fact]
    public async Task Start_over_copies_the_task_for_a_flow_whose_first_node_is_a_built_in_kind()
    {
        const string original = "FT-70412-002";

        await SeedTaskAsync(original, "Design the report", "Describe the report", ["Sample Repo"]);

        var flow = await SaveFlowAsync("Start over design", new FlowDefinitionInput([Agent("design", Designer, "design", "Design {target}")], []));
        var first = await RunAsync(flow.Id, new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("task", null, original)));
        var second = await PostAsync<FlowExecutionView>($"/api/flow-executions/{first.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));
        var copy = await LoadTaskAsync(second.ItemId!);

        Assert.NotEqual(original, copy.Id);
        Assert.Equal(("design", $"agent:{Designer}", "Design the report", first.Id), (copy.Kind, copy.Assignee, copy.Title, Text(JsonDocument.Parse(copy.Data!).RootElement, "startedOverFrom")));
    }

    [Fact]
    public async Task A_start_over_that_fails_after_the_old_execution_ended_leaves_it_as_it_was()
    {
        const string original = "FT-70412-003";

        await SeedTaskAsync(original, "Write the report", "Describe the report", ["Sample Repo"]);

        var flow = await SaveFlowAsync("Start over atomic", Linear());
        var first = await RunAsync(flow.Id, new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("task", null, original)));

        await ExecuteSqlAsync("alter table local_item add constraint flow_rerun_test_no_copy check ((data->>'startedOverFrom') is null) not valid");

        try
        {
            using var scope = host.Host.Services.CreateScope();

            await Assert.ThrowsAnyAsync<Exception>(() => scope.ServiceProvider.GetRequiredService<FlowExecutions>().StartOverAsync(first.Id, new StartOverFlowInput(PowerLoomHost.Vault, true), CancellationToken.None));
        }
        finally
        {
            await ExecuteSqlAsync("alter table local_item drop constraint flow_rerun_test_no_copy");
        }

        Assert.Equal(("running", ItemStatus.Open, 1), ((await LoadExecutionAsync(first.Id)).Status, (await LoadTaskAsync(original)).Status, await ExecutionCountAsync(flow.Id)));
        Assert.Equal([("", "running", "human")], await ExecutionHistoryAsync(first.Id));
    }

    [Fact]
    public async Task A_start_over_and_a_re_run_of_the_same_execution_exclude_each_other()
    {
        var flow = await SaveFlowAsync("Start over or rerun", Linear());
        var first = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(first.Id));

        await SetStatusAsync(plan.Id, ItemStatus.Cancelled);
        await AdvanceAsync(first.Id);

        var results = await Task.WhenAll(RerunInScopeAsync(first.Id), StartOverInScopeAsync(first.Id));
        var refused = Assert.Single(results, result => !result.Ok);

        Assert.Single(results, result => result.Ok);
        Assert.Equal(409, refused.Problem!.Status);
        Assert.Equal(results[1].Ok ? 1 : 0, await StartedOverCountAsync(first.Id));
        Assert.Equal(results[0].Ok ? "running" : "cancelled", (await LoadExecutionAsync(first.Id)).Status);
    }

    [Fact]
    public async Task A_re_run_is_refused_when_the_step_that_failed_the_execution_cannot_be_reopened()
    {
        var flow = await SaveFlowAsync("Rerun stuck", Linear());
        var execution = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await SetAssigneeAsync(plan.Id, "human");
        await SetStatusAsync(plan.Id, ItemStatus.Cancelled);
        await AdvanceAsync(execution.Id);

        Assert.Contains("can't be reopened, so the execution would fail again at once", await RefusedAsync($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault), 409));
        Assert.Equal(("failed", 0), ((await LoadExecutionAsync(execution.Id)).Status, (await ReRunsOfAsync(execution.Id)).Count));
    }

    [Fact]
    public async Task A_cancelled_execution_with_no_stopped_step_resumes_and_the_advancer_carries_on()
    {
        var flow = await SaveFlowAsync("Rerun resume", Linear());
        var execution = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(execution.Id));

        await SetStatusAsync(plan.Id, ItemStatus.InProgress);
        await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/cancel", new { });

        var rerun = await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault));

        Assert.Equal(("running", ItemStatus.InProgress), (rerun.Status, (await LoadTaskAsync(plan.Id)).Status));

        await EndTaskAsync(plan.Id, ItemStatus.Done);

        var build = await HandOffAsync(execution.Id, plan, "build", Building);

        await EndTaskAsync(build.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        Assert.Equal("done", (await LoadExecutionAsync(execution.Id)).Status);
    }

    [Fact]
    public async Task An_execution_that_was_started_over_is_not_re_run_or_started_over_again()
    {
        var flow = await SaveFlowAsync("Start over once", Linear());
        var done = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(done.Id));

        await EndTaskAsync(plan.Id, ItemStatus.Done);

        var build = await HandOffAsync(done.Id, plan, "build", Building);

        await EndTaskAsync(build.Id, ItemStatus.Done);
        await AdvanceAsync(done.Id);

        var second = await PostAsync<FlowExecutionView>($"/api/flow-executions/{done.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault));

        Assert.Equal("done", (await LoadExecutionAsync(done.Id)).Status);
        Assert.Contains($"{done.Id} was started over as {second.Id}", await RefusedAsync($"/api/flow-executions/{done.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault), 409));
        Assert.Contains($"{done.Id} was started over as {second.Id}", await RefusedAsync($"/api/flow-executions/{done.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault, ["build"]), 409));
        Assert.Equal(1, await StartedOverCountAsync(done.Id));
        Assert.Empty(await ReRunsOfAsync(done.Id));

        await PostAsync<FlowExecutionView>($"/api/flow-executions/{second.Id}/cancel", new { });

        Assert.Contains($"{second.Id}", await RefusedAsync($"/api/flow-executions/{done.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault, ["plan"]), 409));
    }

    [Fact]
    public async Task A_cancelled_execution_that_was_started_over_is_not_re_run()
    {
        var flow = await SaveFlowAsync("Start over then rerun", Linear());
        var first = await RunAsync(flow.Id, PbiTarget());
        var second = await PostAsync<FlowExecutionView>($"/api/flow-executions/{first.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));

        Assert.Contains($"{first.Id} was started over as {second.Id}", await RefusedAsync($"/api/flow-executions/{first.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault), 409));
        Assert.Equal("cancelled", (await LoadExecutionAsync(first.Id)).Status);
    }

    [Fact]
    public async Task A_runner_that_times_out_stopping_a_step_is_reported_in_the_answer_after_the_start_over_committed()
    {
        var flow = await SaveFlowAsync("Start over timeout", Linear());
        var first = await RunAsync(flow.Id, PbiTarget());
        var plan = Assert.Single(await TasksOfAsync(first.Id));
        var runner = host.Host.Services.GetRequiredService<Probes.FakeRunnerClient>();

        await SetStatusAsync(plan.Id, ItemStatus.InProgress);
        runner.StopError = new TaskCanceledException("The request timed out.");

        try
        {
            var second = await PostAsync<FlowExecutionView>($"/api/flow-executions/{first.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));

            Assert.Equal("running", second.Status);
            Assert.Contains($"The runner didn't stop {plan.Id}", Assert.Single(second.Warnings!));
            Assert.Equal("cancelled", (await LoadExecutionAsync(first.Id)).Status);
        }
        finally
        {
            runner.StopError = null;
        }
    }

    [Fact]
    public async Task A_start_over_of_a_task_lists_the_bugs_once_in_the_copy_the_start_hand_off_carries_them()
    {
        const string original = "FT-70412-004";

        await SeedBugAsync(70414, "Crash on load", "Steps: load twice");
        await SeedTaskAsync(original, "Write the report", "Describe the report", ["Sample Repo"]);

        var flow = await SaveFlowAsync("Start over task bugs", FanIn());
        var first = await RunAsync(flow.Id, new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("task", null, original)));

        await MarkBugHandledAsync(70414, first.Id);

        var second = await PostAsync<FlowExecutionView>($"/api/flow-executions/{first.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));
        var copy = await LoadTaskAsync(second.ItemId!);
        var other = Assert.Single(await TasksOfAsync(second.Id), task => NodeOf(task) == "b");

        Assert.Single(System.Text.RegularExpressions.Regex.Matches(copy.Body!, "Bug 70414: Crash on load"));
        Assert.DoesNotContain("Crash on load", other.Body);
        Assert.Equal(second.Id, await BugHandlerAsync(70414));

        var third = await PostAsync<FlowExecutionView>($"/api/flow-executions/{second.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));

        Assert.Single(System.Text.RegularExpressions.Regex.Matches((await LoadTaskAsync(third.ItemId!)).Body!, "Bug 70414: Crash on load"));
    }

    private async Task<Outcome<FlowExecution>> StartOverInScopeAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        var started = await scope.ServiceProvider.GetRequiredService<FlowExecutions>().StartOverAsync(executionId, new StartOverFlowInput(PowerLoomHost.Vault), CancellationToken.None);

        return started.Ok ? Outcome<FlowExecution>.Success(started.Value.Execution) : Outcome<FlowExecution>.Failure(started.Problem);
    }

    private async Task<int> StartedOverCountAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.CountAsync(row => row.StartedOverFrom == executionId);
    }

    private async Task ExecuteSqlAsync(string sql)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlRawAsync(sql);
    }

    private async Task SetAssigneeAsync(string taskId, string assignee)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Assignee, assignee));
    }

    private async Task SeedBugAsync(int adoId, string title, string description)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (await db.WorkItems.AnyAsync(row => row.AdoId == adoId))
            return;

        db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Bug", Title = title, DescriptionMd = description, AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        db.Bugs.Add(new Bug { WorkItemId = adoId, PbiId = AdoId, ReportedBy = "test", Source = BugSource.Internal, FoundIn = PipelineStatus.New });
        await db.SaveChangesAsync();
    }

    private async Task MarkBugHandledAsync(int bugId, string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        await Bugs.MarkExecutionAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), bugId, executionId, CancellationToken.None);
    }

    private async Task<string?> BugHandlerAsync(int bugId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Bugs.AsNoTracking().Where(bug => bug.WorkItemId == bugId).Select(bug => bug.HandledExecutionId).SingleAsync();
    }

    private async Task MakeALegacyPbiExecutionAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.Where(row => row.Id == executionId).ExecuteUpdateAsync(set => set.SetProperty(row => row.TargetKind, FlowTargetKinds.Pbi).SetProperty(row => row.PbiId, AdoId).SetProperty(row => row.ItemId, (string?)null));
    }

    private async Task<FlowExecutionView> RunAsync(string flowId, RunFlowInput input)
    {
        return FlowRunsOnPbi.IsPbiTarget(input) ? await FlowRunsOnPbi.RunAsync(host, flowId, input) : await PostAsync<FlowExecutionView>($"/api/flows/{flowId}/run", input);
    }

    private async Task<T> PostAsync<T>(string url, object body)
    {
        return (await host.Host.PostJson(body, url).Receive<T>())!;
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

    private async Task<Outcome<FlowExecution>> RerunInScopeAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<FlowExecutions>().RerunAsync(executionId, new RerunFlowExecutionInput(PowerLoomHost.Vault), CancellationToken.None);
    }

    private async Task<SavedFlow> SaveFlowAsync(string name, FlowDefinitionInput definition, string? id = null, string? approval = null)
    {
        return (await host.Host.PutJson(new FlowInput(id, PowerLoomHost.Vault, name, definition, Approval: approval), "/api/flows").Receive<SavedFlow>())!;
    }

    private async Task<FlowAdvanceResult> AdvanceAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<FlowAdvancer>().AdvanceAsync(executionId, CancellationToken.None);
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

    private async Task<int> ExecutionCountAsync(string flowId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.CountAsync(execution => execution.FlowId == flowId);
    }

    private async Task<List<(string From, string To, string Actor)>> ExecutionHistoryAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();
        var rows = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityKind == EntityKind.FlowExecution && row.EntityId == executionId).OrderBy(row => row.Id).ToListAsync();

        return rows.Select(row => (row.FromStatus ?? "", row.ToStatus, row.Actor)).ToList();
    }

    private async Task<List<(string From, string To, string Actor)>> ReRunsOfAsync(string executionId)
    {
        return (await ExecutionHistoryAsync(executionId)).Where(row => row.From != "" && row.To == "running").ToList();
    }

    private async Task<int> ItemHistoryCountAsync(string itemId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().CountAsync(row => row.EntityKind == EntityKind.Item && row.EntityId == itemId);
    }

    private async Task<int> ItemHistoryCountToAsync(string itemId, string status)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().CountAsync(row => row.EntityKind == EntityKind.Item && row.EntityId == itemId && row.ToStatus == status);
    }

    private async Task<string?> LastStatusActorAsync(string itemId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityKind == EntityKind.Item && row.EntityId == itemId).OrderByDescending(row => row.Id).Select(row => row.Actor).FirstOrDefaultAsync();
    }

    private async Task SetStatusAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    // Open again after a run that failed: an attempt counted, held with a reason.
    private async Task SetFailedRunAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Attempts, 2).SetProperty(item => item.HeldBy, "[\"rate-limit\"]"));
    }

    // What the runner does at the end of a run: a run row with its outcome, and the task's status.
    private async Task EndTaskAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.AgentRuns.Add(new AgentRun { PbiId = AdoId, ItemId = taskId, Stage = Planner, Outcome = RunOutcome.Success, EndedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        await db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    // The agent's hand-off: the called node's task, carrying the node's key, waiting for the sender.
    private async Task<LocalItem> HandOffAsync(string executionId, LocalItem from, string nodeId, string kind)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var data = new Dictionary<string, object?> { ["flowExecutionId"] = executionId, ["flowNodeId"] = nodeId, ["key"] = FlowTaskData.KeyOf(executionId, nodeId), ["dependsOn"] = new[] { from.Id }, ["goal"] = "Continue" };
        var task = new LocalItem { Id = $"XT-{from.Id}-{Guid.NewGuid():N}"[..24], Kind = kind, PbiId = from.PbiId, Vault = PowerLoomHost.Vault, ParentId = from.Id, Title = $"Hand-off to {nodeId}", Status = ItemStatus.Open, Assignee = $"agent:{Builder}", Data = JsonSerializer.Serialize(data), HeldBy = "[]" };

        db.LocalItems.Add(task);
        await db.SaveChangesAsync();

        return task;
    }

    private async Task SeedTaskAsync(string id, string title, string description, string[] repos)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var data = JsonSerializer.Serialize(new Dictionary<string, object?> { ["createdBy"] = "user", ["repos"] = repos });

        if (!await db.LocalItems.AnyAsync(row => row.Id == id))
            db.LocalItems.Add(new LocalItem { Id = id, Kind = "planning", PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = title, Body = description, Status = ItemStatus.Open, Assignee = "agent:*", Data = data, HeldBy = "[]" });

        await db.SaveChangesAsync();
    }

    private static Task SeedAgentAsync(PowerLoomDbContext db, string id, string[] handles)
    {
        var definition = JsonSerializer.Serialize(new { id, label = id, enabled = false, handles, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        return db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({id}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    // plan → build (required) → review (optional); the engine creates plan, the agents hand off to build.
    private static FlowDefinitionInput Linear()
    {
        return new FlowDefinitionInput(
            [Agent("plan", Planner, Planning, "Plan {target}"), Agent("build", Builder, Building), Agent("review", Builder, Reviewing)],
            [Edge("e1", "plan", "build"), Edge("e2", "build", "review", "optional")]);
    }

    // a and b start the execution (nothing leads into them); both hand off to c.
    private static FlowDefinitionInput FanIn()
    {
        return new FlowDefinitionInput(
            [Agent("a", Builder, Building), Agent("b", Builder, Building), Agent("c", Builder, Reviewing)],
            [Edge("e1", "a", "c"), Edge("e2", "b", "c")]);
    }

    private static FlowNodeInput Agent(string id, string agent, string kind, string title = "{kind} for {flow}") => new(id, "agent", agent, kind, title, 1, new FlowPosition(320, 80));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind = "required") => new(id, from, to, kind);

    private static RunFlowInput PbiTarget() => new(PowerLoomHost.Vault, new FlowTargetInput("pbi", AdoId, null));

    private static string? Text(JsonElement element, string name) => element.GetProperty(name).GetString();

    private static string? NodeOf(LocalItem task) => FlowTaskData.NodeIdOf(task.Data);

    private static string? KeyOf(LocalItem task) => JsonDocument.Parse(task.Data!).RootElement.GetProperty("key").GetString();
}
