using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text.Json;

namespace PowerLoom.Api.Tests.Flows;

// User decision 2026-11-29 (F12): cancelling an execution stops every run still working for its tasks (the entry agent's or the
// Coordinator's, the workers') as task_stop does, and the steps those runs held end cancelled. A run that ended before is left alone.
// The agents are disabled, so nothing claims the tasks unasked; FakeRunnerClient says which tasks the runner runs and what a stopped
// run does to its task (it blocks it, as the runner's end of a stopped run does).
[Collection(PowerLoomCollection.Name)]
public sealed class FlowCancelStopsRunsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Builder = "flow-cancel-builder";
    private const string Building = "flow-cancel-building";
    private const string Reviewing = "flow-cancel-review";
    private const int AdoId = 70419;

    private readonly FlowTestAdo _ado = new();

    private FakeRunnerClient Runner => host.Host.Services.GetRequiredService<FakeRunnerClient>();

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedAgentAsync(db, Builder, [Building, Reviewing]);
        await _ado.EnableAsync(db);

        if (!await db.WorkItems.AnyAsync(row => row.AdoId == AdoId))
            db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Flow cancel PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
        Runner.OnStopped = BlockTaskAsync;
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        Runner.OnStopped = null;
        Runner.RunningTasks.Clear();
        Runner.StopError = null;
        Runner.StopDelay = TimeSpan.Zero;
        Runner.BeforeStop = null;
        Runner.Stops.Clear();

        await FlowTestExecutions.CancelActiveAsync(db);
        await db.Database.ExecuteSqlAsync($"DELETE FROM local_item WHERE id ~ '^(HT|Q|F)-70419-5'");
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Builder}");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task Cancelling_a_fixed_execution_stops_its_running_steps_and_ends_them_cancelled()
    {
        var execution = await RunFixedAsync();
        var (first, second) = await StartBothStepsAsync(execution);

        var cancelled = await CancelAsync(execution.Id);

        Assert.Equal("cancelled", cancelled.Status);
        Assert.Empty(cancelled.Warnings ?? []);
        Assert.Equal([first.Id, second.Id], Runner.Stops.Order());
        Assert.Equal([ItemStatus.Cancelled, ItemStatus.Cancelled], [(await LoadTaskAsync(first.Id)).Status, (await LoadTaskAsync(second.Id)).Status]);
        Assert.All(cancelled.Steps.Where(step => step.ItemId is not null), step => Assert.Equal("cancelled", step.Status));
    }

    [Fact]
    public async Task A_step_whose_run_already_finished_is_left_as_it_is_and_only_the_running_one_is_stopped()
    {
        var execution = await RunFixedAsync();
        var (finished, running) = await StartBothStepsAsync(execution);

        await SetStatusAsync(finished.Id, ItemStatus.Done);
        Runner.RunningTasks.Remove(finished.Id);

        var cancelled = await CancelAsync(execution.Id);

        Assert.Empty(cancelled.Warnings ?? []);
        Assert.Equal([running.Id], Runner.Stops);
        Assert.Equal((ItemStatus.Done, ItemStatus.Cancelled), ((await LoadTaskAsync(finished.Id)).Status, (await LoadTaskAsync(running.Id)).Status));
    }

    [Fact]
    public async Task Cancelling_an_orchestrated_execution_stops_the_Coordinator_and_its_running_worker_and_leaves_a_finished_worker()
    {
        const string entry = "FT-70419-401";
        const string running = "XT-70419-401";
        const string finished = "XT-70419-402";

        await SeedTaskAsync(entry, executionId: null, ItemStatus.Open);

        var flow = await SaveFlowAsync($"Cancel coordinated {Guid.NewGuid():N}", new FlowDefinitionInput([Agent("coordinate", Reviewing) with { Entry = true }, Agent("review", Reviewing)], [Edge("e1", "coordinate", "review")], Kind: FlowKinds.Orchestrated));
        var execution = await PostAsync<FlowExecutionView>($"/api/flows/{flow.Id}/run", new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("task", null, entry)));

        await SeedTaskAsync(running, execution.Id, ItemStatus.InProgress);
        await SeedTaskAsync(finished, execution.Id, ItemStatus.Done);
        await SetStatusAsync(entry, ItemStatus.InProgress);
        Runner.RunningTasks.UnionWith([entry, running]);
        Runner.Stops.Clear();

        var cancelled = await CancelAsync(execution.Id);

        Assert.Empty(cancelled.Warnings ?? []);
        Assert.Equal([entry, running], Runner.Stops.Order());
        Assert.Equal([ItemStatus.Cancelled, ItemStatus.Cancelled, ItemStatus.Done], [(await LoadTaskAsync(entry)).Status, (await LoadTaskAsync(running)).Status, (await LoadTaskAsync(finished)).Status]);
        Assert.Equal("cancelled", (await LoadExecutionAsync(execution.Id)).Status);
    }

    [Fact]
    public async Task A_step_the_runner_does_not_run_is_freed_as_a_stop_frees_it_and_ends_cancelled()
    {
        var execution = await RunFixedAsync();
        var (orphan, _) = await StartBothStepsAsync(execution);

        Runner.RunningTasks.Remove(orphan.Id);

        var cancelled = await CancelAsync(execution.Id);

        Assert.Empty(cancelled.Warnings ?? []);
        Assert.Equal(ItemStatus.Cancelled, (await LoadTaskAsync(orphan.Id)).Status);
    }

    // Bug 9000020: steps waiting for the daily budget are in progress with no run while the runner checks them, and the runner's
    // stop ends nothing there. The stops free them at once, so the cancel ends them cancelled and reports no run that doesn't exist.
    [Fact]
    public async Task Steps_the_runner_holds_before_their_runs_start_are_freed_and_no_run_is_reported()
    {
        var execution = await RunFixedAsync();
        var (first, second) = await StartBothStepsAsync(execution);

        Runner.OnStopped = null;

        var cancelled = await CancelAsync(execution.Id);

        Assert.Empty(cancelled.Warnings ?? []);
        Assert.Equal([first.Id, second.Id], Runner.Stops.Order());
        Assert.Equal([ItemStatus.Cancelled, ItemStatus.Cancelled], [(await LoadTaskAsync(first.Id)).Status, (await LoadTaskAsync(second.Id)).Status]);
    }

    [Fact]
    public async Task A_run_that_does_not_end_in_time_is_reported_and_the_execution_is_cancelled_all_the_same()
    {
        var execution = await RunFixedAsync();
        var (stubborn, _) = await StartBothStepsAsync(execution);

        await SeedOpenRunAsync(stubborn.Id);
        Runner.OnStopped = null;

        var cancelled = await CancelAsync(execution.Id);

        Assert.Equal("cancelled", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Equal(ItemStatus.InProgress, (await LoadTaskAsync(stubborn.Id)).Status);
        Assert.Contains(cancelled.Warnings!, warning => warning.StartsWith($"{stubborn.Id}'s run was told to stop but is still working"));
    }

    [Fact]
    public async Task A_runner_that_times_out_is_reported_in_the_answer_after_the_cancel_committed()
    {
        var execution = await RunFixedAsync();
        var (first, second) = await StartBothStepsAsync(execution);

        Runner.StopError = new TaskCanceledException("The request timed out.");

        var cancelled = await CancelAsync(execution.Id);

        Assert.Equal("cancelled", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Equal(2, cancelled.Warnings!.Count(warning => warning.Contains("was not stopped")));
        Assert.Equal([ItemStatus.InProgress, ItemStatus.InProgress], [(await LoadTaskAsync(first.Id)).Status, (await LoadTaskAsync(second.Id)).Status]);
    }

    [Fact]
    public async Task A_re_run_resumes_a_step_that_was_still_in_progress_when_its_stop_timed_out()
    {
        var execution = await RunFixedAsync();
        var (first, _) = await StartBothStepsAsync(execution);

        Runner.StopError = new TaskCanceledException("The request timed out.");

        await CancelAsync(execution.Id);

        Runner.StopError = null;

        var rerun = await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault));

        Assert.Equal(("running", ItemStatus.InProgress), (rerun.Status, (await LoadTaskAsync(first.Id)).Status));
    }

    [Fact]
    public async Task A_run_that_ended_by_itself_just_before_its_stop_is_cancelled_all_the_same_and_not_claimed_again()
    {
        var execution = await RunFixedAsync();
        var (first, second) = await StartBothStepsAsync(execution);

        Runner.BeforeStop = taskId => taskId == first.Id ? SetStatusAsync(taskId, ItemStatus.Open) : Task.CompletedTask;

        var cancelled = await CancelAsync(execution.Id);

        Assert.Empty(cancelled.Warnings ?? []);
        Assert.Equal([ItemStatus.Cancelled, ItemStatus.Cancelled], [(await LoadTaskAsync(first.Id)).Status, (await LoadTaskAsync(second.Id)).Status]);
        Assert.False(await ClaimAsync(first.Id));
    }

    [Fact]
    public async Task A_caller_that_drops_while_the_cancel_waits_does_not_leave_the_step_blocked()
    {
        var execution = await RunFixedAsync();
        var (first, second) = await StartBothStepsAsync(execution);
        using var dropped = new CancellationTokenSource();

        Runner.OnStopped = async taskId =>
        {
            await dropped.CancelAsync();
            await BlockTaskAsync(taskId);
        };

        using var scope = host.Host.Services.CreateScope();
        var cancelled = await scope.ServiceProvider.GetRequiredService<FlowExecutions>().CancelAsync(execution.Id, PowerLoomHost.Vault, dropped.Token);

        Assert.True(cancelled.Ok);
        Assert.Equal([ItemStatus.Cancelled, ItemStatus.Cancelled], [(await LoadTaskAsync(first.Id)).Status, (await LoadTaskAsync(second.Id)).Status]);
    }

    [Fact]
    public async Task A_caller_that_drops_right_after_the_cancel_committed_still_has_the_waiting_tasks_cancelled()
    {
        var execution = await RunFixedAsync();
        using var dropped = new CancellationTokenSource();
        using var scope = host.Host.Services.CreateScope();

        scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().SavedChanges += (_, _) => dropped.Cancel();

        var cancelled = await scope.ServiceProvider.GetRequiredService<FlowExecutions>().CancelAsync(execution.Id, PowerLoomHost.Vault, dropped.Token);

        Assert.True(cancelled.Ok);
        Assert.All(await TasksOfAsync(execution.Id), task => Assert.Equal(ItemStatus.Cancelled, task.Status));
    }

    [Fact]
    public async Task A_caller_that_drops_after_a_start_over_committed_still_has_the_old_runs_stopped()
    {
        var execution = await RunFixedAsync();
        var (first, second) = await StartBothStepsAsync(execution);
        using var dropped = new CancellationTokenSource();
        using var scope = host.Host.Services.CreateScope();

        scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().ChangeTracker.Tracked += (_, tracked) => DropWhenSecondStepIsAddedFor(tracked, execution.Id, dropped);

        var error = await Record.ExceptionAsync(() => scope.ServiceProvider.GetRequiredService<FlowExecutions>().StartOverAsync(execution.Id, new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true), dropped.Token));

        Assert.IsAssignableFrom<OperationCanceledException>(error);
        Assert.Equal("cancelled", (await LoadExecutionAsync(execution.Id)).Status);
        Assert.Equal([first.Id, second.Id], Runner.Stops.Order());
    }

    private static void DropWhenSecondStepIsAddedFor(EntityTrackedEventArgs tracked, string oldExecutionId, CancellationTokenSource dropped)
    {
        var isNewSecondStep = tracked.Entry is { State: EntityState.Added, Entity: LocalItem { FlowExecutionId: { } owner } item } && owner != oldExecutionId && FlowTaskData.NodeIdOf(item.Data) == "b";

        if (isNewSecondStep)
            dropped.Cancel();
    }

    [Fact]
    public async Task The_stops_go_out_together_and_one_the_runner_is_slow_over_is_reported_without_holding_the_cancel()
    {
        var execution = await RunFixedAsync();
        var (first, second) = await StartBothStepsAsync(execution);

        Runner.StopDelay = TimeSpan.FromMilliseconds(300);
        Runner.MaxConcurrentStops = 0;

        var together = await CancelAsync(execution.Id);

        Assert.Empty(together.Warnings ?? []);
        Assert.Equal(2, Runner.MaxConcurrentStops);
        Assert.Equal([ItemStatus.Cancelled, ItemStatus.Cancelled], [(await LoadTaskAsync(first.Id)).Status, (await LoadTaskAsync(second.Id)).Status]);

        var slow = await RunFixedAsync();
        var (slowFirst, slowSecond) = await StartBothStepsAsync(slow);

        Runner.StopDelay = TimeSpan.FromSeconds(30);

        var started = DateTime.UtcNow;
        var cancelled = await CancelAsync(slow.Id);

        Assert.True(DateTime.UtcNow - started < TimeSpan.FromSeconds(10));
        Assert.Equal([$"{slowFirst.Id} was not stopped", $"{slowSecond.Id} was not stopped"], cancelled.Warnings!.Select(warning => warning[..warning.IndexOf(" (", StringComparison.Ordinal)]).Order());
    }

    [Fact]
    public async Task A_task_of_a_cancelled_execution_is_never_claimed_and_one_of_a_running_execution_is()
    {
        var cancelled = await RunFixedAsync();
        var (stopped, _) = await StartBothStepsAsync(cancelled);

        await CancelAsync(cancelled.Id);
        await SetStatusAsync(stopped.Id, ItemStatus.Open);

        var running = await RunFixedAsync();
        var alive = Assert.Single(await TasksOfAsync(running.Id), task => FlowTaskData.NodeIdOf(task.Data) == "a");

        Assert.False(await ClaimAsync(stopped.Id));
        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(stopped.Id)).Status);
        Assert.True(await ClaimAsync(alive.Id));
    }

    [Fact]
    public async Task A_task_a_dispatch_claimed_meanwhile_is_not_cancelled_over_its_claim()
    {
        var execution = await RunFixedAsync();
        var (first, _) = await StartBothStepsAsync(execution);

        await SetStatusAsync(first.Id, ItemStatus.Open);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var seen = await db.LocalItems.SingleAsync(item => item.Id == first.Id);

        await SetStatusAsync(first.Id, ItemStatus.InProgress);

        var cancelled = await ItemStatusChange.CancelIfWaitingAsync(db, seen, "human", CancellationToken.None);

        Assert.False(cancelled);
        Assert.Equal(ItemStatus.InProgress, seen.Status);
        Assert.Equal(ItemStatus.InProgress, (await LoadTaskAsync(first.Id)).Status);
    }

    // The next run on the PBI waits for every open person item of it (TaskValidation), so what only the cancelled execution needed goes with it.
    [Fact]
    public async Task Cancelling_an_execution_dismisses_the_person_items_only_it_needs_and_keeps_findings_and_other_executions_items()
    {
        var other = await RunFixedAsync();

        await CancelAsync(other.Id);

        var execution = await RunFixedAsync();

        await SeedPersonItemAsync("HT-70419-501", ItemKinds.Human, execution.Id, ItemStatus.Open);
        await SeedPersonItemAsync("Q-70419-501", ItemKinds.Question, execution.Id, ItemStatus.Open);
        await SeedPersonItemAsync("F-70419-501", ItemKinds.Finding, execution.Id, ItemStatus.Open);
        await SeedPersonItemAsync("HT-70419-502", ItemKinds.Human, null, ItemStatus.Open);
        await SeedPersonItemAsync("HT-70419-503", ItemKinds.Human, other.Id, ItemStatus.Open);
        await SeedPersonItemAsync("HT-70419-504", ItemKinds.Human, execution.Id, ItemStatus.Done);
        await SeedPersonItemAsync("HT-70419-505", ItemKinds.Human, null, ItemStatus.Open, TimeSpentData(execution.Id));
        await SeedPersonItemAsync("HT-70419-506", ItemKinds.Human, null, ItemStatus.Open, TimeSpentData(other.Id));

        await CancelAsync(execution.Id);

        Assert.Equal(
            [ItemStatus.Dismissed, ItemStatus.Dismissed, ItemStatus.Open, ItemStatus.Open, ItemStatus.Open, ItemStatus.Done, ItemStatus.Dismissed, ItemStatus.Open],
            [await StatusOfAsync("HT-70419-501"), await StatusOfAsync("Q-70419-501"), await StatusOfAsync("F-70419-501"), await StatusOfAsync("HT-70419-502"), await StatusOfAsync("HT-70419-503"), await StatusOfAsync("HT-70419-504"), await StatusOfAsync("HT-70419-505"), await StatusOfAsync("HT-70419-506")]);
        Assert.Equal("cancelled", (await LoadExecutionAsync(execution.Id)).Status);
    }

    private static string TimeSpentData(string executionId) => JsonSerializer.Serialize(new { timeSpent = new { executionId, pbiId = AdoId, taskId = (string?)null } });

    private async Task<ItemStatus> StatusOfAsync(string id) => (await LoadTaskAsync(id)).Status;

    private async Task SeedPersonItemAsync(string id, string kind, string? executionId, ItemStatus status, string data = "{}")
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = kind, PbiId = AdoId, FlowExecutionId = executionId, Vault = PowerLoomHost.Vault, Title = id, Status = status, Assignee = "human", Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private async Task<bool> ClaimAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await TaskClaims.ClaimAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), taskId, "test", CancellationToken.None);
    }

    private async Task<FlowExecutionView> RunFixedAsync()
    {
        var flow = await SaveFlowAsync($"Cancel fixed {Guid.NewGuid():N}", new FlowDefinitionInput([Agent("a", Building), Agent("b", Building), Agent("c", Reviewing)], [Edge("e1", "a", "c"), Edge("e2", "b", "c")]));

        return await FlowRunsOnPbi.RunAsync(host, flow.Id, new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("pbi", AdoId, null)));
    }

    // Both start steps are in progress and the runner runs both.
    private async Task<(LocalItem First, LocalItem Second)> StartBothStepsAsync(FlowExecutionView execution)
    {
        var tasks = await TasksOfAsync(execution.Id);
        var first = Assert.Single(tasks, task => FlowTaskData.NodeIdOf(task.Data) == "a");
        var second = Assert.Single(tasks, task => FlowTaskData.NodeIdOf(task.Data) == "b");

        await SetStatusAsync(first.Id, ItemStatus.InProgress);
        await SetStatusAsync(second.Id, ItemStatus.InProgress);
        Runner.RunningTasks.UnionWith([first.Id, second.Id]);
        Runner.Stops.Clear();

        return (first, second);
    }

    private Task<FlowExecutionView> CancelAsync(string executionId) => PostAsync<FlowExecutionView>($"/api/flow-executions/{executionId}/cancel", new { vault = PowerLoomHost.Vault });

    // A run that works on the task: its stop ends it later, by the run's own end.
    private async Task SeedOpenRunAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.AgentRuns.Add(new AgentRun { PbiId = AdoId, ItemId = taskId, Stage = Builder, Outcome = RunOutcome.Running, StartedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    private async Task BlockTaskAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Blocked).SetProperty(item => item.HeldBy, "[\"Stopped in PowerLoom.\"]"));
    }

    private async Task<T> PostAsync<T>(string url, object body)
    {
        return (await host.Host.PostJson(body, url).Receive<T>())!;
    }

    private async Task<SavedFlow> SaveFlowAsync(string name, FlowDefinitionInput definition)
    {
        return (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, definition), "/api/flows").Receive<SavedFlow>())!;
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

    private async Task SetStatusAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    // The target task of an orchestrated execution (no execution yet), or a worker task the Coordinator made in it.
    private async Task SeedTaskAsync(string id, string? executionId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var data = executionId is null ? """{"createdBy":"user"}""" : """{"flowNodeId":"review"}""";

        db.LocalItems.Add(new LocalItem { Id = id, Kind = Reviewing, PbiId = AdoId, FlowExecutionId = executionId, Vault = PowerLoomHost.Vault, Title = id, Status = status, Assignee = executionId is null ? "agent:*" : $"agent:{Builder}", Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private static Task SeedAgentAsync(PowerLoomDbContext db, string id, string[] handles)
    {
        var definition = JsonSerializer.Serialize(new { id, label = id, enabled = false, handles, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        return db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({id}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private static FlowNodeInput Agent(string id, string kind) => new(id, "agent", Builder, kind, "{kind} for {flow}", 1, new FlowPosition(320, 80));

    private static FlowEdgeInput Edge(string id, string from, string to) => new(id, from, to, "required");
}
