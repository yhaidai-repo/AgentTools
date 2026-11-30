using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using System.Text.Json;

namespace PowerLoom.Api.Tests.Flows;

// Continue on a running execution (user decision 2026-11-30): its blocked steps (a stopped run, an aborted one, a partial result) reopen
// the way a task's Continue does, and the steps that are done, open or in progress stay as they are. Refused while a run is in progress,
// and a step that waits for a person's open item is left to that item. The agent is disabled, so the tasks stay open.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowContinueRunningTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Builder = "flow-continue-builder";
    private const string Building = "flow-continue-building";
    private const string Reviewing = "flow-continue-review";
    private const string Documenting = "flow-continue-docs";
    private const string StoppedReason = "Stopped in PowerLoom. Continue it from what the run kept, or Re-run.";
    private const int AdoId = 70418;

    private readonly FlowTestAdo _ado = new();

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = JsonSerializer.Serialize(new { id = Builder, label = Builder, enabled = false, handles = new[] { Building, Reviewing, Documenting }, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Builder}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
        await _ado.EnableAsync(db);

        if (!await db.WorkItems.AnyAsync(row => row.AdoId == AdoId))
            db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Flow continue PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await FlowTestExecutions.CancelActiveAsync(db);
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Builder}");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task A_running_execution_reopens_only_its_blocked_steps_and_keeps_the_others()
    {
        var execution = await RunFanInAsync("Continue stopped");
        var (a, b) = await StartStepsAsync(execution.Id);

        await BlockAsync(a.Id);

        var continued = await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault));
        var reopened = await LoadTaskAsync(a.Id);

        Assert.Equal(("running", ItemStatus.Open, "[]", false), (continued.Status, reopened.Status, reopened.HeldBy, reopened.StartOver));
        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(b.Id)).Status);
        Assert.Equal([("", "running", "flow")], await ExecutionHistoryAsync(execution.Id));
    }

    [Fact]
    public async Task A_running_execution_can_re_run_its_blocked_steps_from_scratch()
    {
        var execution = await RunFanInAsync("Continue fresh");
        var (a, _) = await StartStepsAsync(execution.Id);

        await BlockAsync(a.Id);
        await PostAsync<FlowExecutionView>($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault, StartOver: true));

        Assert.True((await LoadTaskAsync(a.Id)).StartOver);
    }

    [Fact]
    public async Task A_running_execution_is_not_continued_while_a_run_is_in_progress()
    {
        var execution = await RunFanInAsync("Continue refused while running");
        var (a, b) = await StartStepsAsync(execution.Id);

        await BlockAsync(a.Id);
        await SetStatusAsync(b.Id, ItemStatus.InProgress);

        var refused = await RefusedAsync($"/api/flow-executions/{execution.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault), 409);

        Assert.Contains($"A run of {execution.Id} is in progress ({b.Id})", refused);
        Assert.Equal(ItemStatus.Blocked, (await LoadTaskAsync(a.Id)).Status);
    }

    [Fact]
    public async Task A_running_execution_with_no_stopped_step_has_nothing_to_continue_and_takes_no_step_names()
    {
        var execution = await RunFanInAsync("Continue nothing");
        var url = $"/api/flow-executions/{execution.Id}/rerun";

        await StartStepsAsync(execution.Id);

        Assert.Contains("none of its steps is stopped", await RefusedAsync(url, new RerunFlowExecutionInput(PowerLoomHost.Vault), 409));
        Assert.Contains("nodeIds is for a done execution only", await RefusedAsync(url, new RerunFlowExecutionInput(PowerLoomHost.Vault, ["a"]), 400));
    }

    [Fact]
    public async Task A_blocked_step_that_waits_for_a_person_is_left_to_that_item_while_the_others_continue()
    {
        var execution = await RunFanInAsync("Continue person");
        var (a, b) = await StartStepsAsync(execution.Id);
        var question = await SeedPersonItemAsync("HT-70418-001");
        var url = $"/api/flow-executions/{execution.Id}/rerun";

        await BlockAsync(a.Id, dependsOn: question.Id);

        Assert.Contains($"{a.Id} waits for {question.Id}", await RefusedAsync(url, new RerunFlowExecutionInput(PowerLoomHost.Vault), 409));

        await BlockAsync(b.Id);
        await PostAsync<FlowExecutionView>(url, new RerunFlowExecutionInput(PowerLoomHost.Vault));

        Assert.Equal((ItemStatus.Blocked, ItemStatus.Open), ((await LoadTaskAsync(a.Id)).Status, (await LoadTaskAsync(b.Id)).Status));
    }

    [Fact]
    public async Task A_node_only_optional_calls_lead_to_is_optional_not_called_once_its_caller_is_done_and_pending_before()
    {
        var flow = await SaveFlowAsync("Optional not called", Documented());
        var execution = await RunAsync(flow.Id);
        var build = Assert.Single(await TasksOfAsync(execution.Id));

        Assert.Equal([("build", "open"), ("docs", FlowSteps.Pending)], await StepStatusesAsync(execution.Id));

        await SetStatusAsync(build.Id, ItemStatus.Done);

        Assert.Equal([("build", "done"), ("docs", FlowSteps.OptionalNotCalled)], await StepStatusesAsync(execution.Id));
    }

    private async Task<FlowExecutionView> RunFanInAsync(string name)
    {
        var flow = await SaveFlowAsync(name, FanIn());

        return await RunAsync(flow.Id);
    }

    private async Task<(LocalItem A, LocalItem B)> StartStepsAsync(string executionId)
    {
        var tasks = await TasksOfAsync(executionId);

        return (Assert.Single(tasks, task => NodeOf(task) == "a"), Assert.Single(tasks, task => NodeOf(task) == "b"));
    }

    private async Task<List<(string NodeId, string Status)>> StepStatusesAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();
        var execution = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().SingleAsync(row => row.Id == executionId);
        var view = await scope.ServiceProvider.GetRequiredService<FlowExecutions>().ViewAsync(execution, CancellationToken.None);

        return view.Steps.Select(step => (step.NodeId, step.Status)).ToList();
    }

    private async Task BlockAsync(string taskId, string? dependsOn = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = await db.LocalItems.SingleAsync(item => item.Id == taskId);
        var data = JsonSerializer.Deserialize<Dictionary<string, object?>>(task.Data!)!;

        if (dependsOn is not null)
            data["dependsOn"] = new[] { dependsOn };

        task.Status = ItemStatus.Blocked;
        task.HeldBy = JsonSerializer.Serialize(new[] { StoppedReason });
        task.Data = JsonSerializer.Serialize(data);
        await db.SaveChangesAsync();
    }

    private async Task<LocalItem> SeedPersonItemAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var item = new LocalItem { Id = id, Kind = "human", PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "A person's task", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]" };

        db.LocalItems.Add(item);
        await db.SaveChangesAsync();

        return item;
    }

    private async Task SetStatusAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task<List<(string From, string To, string Actor)>> ExecutionHistoryAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();
        var rows = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityKind == EntityKind.FlowExecution && row.EntityId == executionId).OrderBy(row => row.Id).ToListAsync();

        return rows.Select(row => (row.FromStatus ?? "", row.ToStatus, row.Actor)).ToList();
    }

    private async Task<LocalItem> LoadTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<List<LocalItem>> TasksOfAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await FlowExecutionTasks.LoadAllAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), executionId, CancellationToken.None);
    }

    private async Task<FlowExecutionView> RunAsync(string flowId) => await FlowRunsOnPbi.RunAsync(host, flowId, new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("pbi", AdoId, null)));

    private async Task<T> PostAsync<T>(string url, object body) => (await host.Host.PostJson(body, url).Receive<T>())!;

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

    private async Task<SavedFlow> SaveFlowAsync(string name, FlowDefinitionInput definition)
    {
        return (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, definition), "/api/flows").Receive<SavedFlow>())!;
    }

    // a and b start the execution (nothing leads into them); both hand off to c.
    private static FlowDefinitionInput FanIn()
    {
        return new FlowDefinitionInput(
            [Agent("a", Building), Agent("b", Building), Agent("c", Reviewing)],
            [Edge("e1", "a", "c"), Edge("e2", "b", "c")]);
    }

    // build starts the execution and may call docs.
    private static FlowDefinitionInput Documented()
    {
        return new FlowDefinitionInput([Agent("build", Building), Agent("docs", Documenting)], [Edge("e1", "build", "docs", "optional")]);
    }

    private static FlowNodeInput Agent(string id, string kind) => new(id, "agent", Builder, kind, "{kind} for {flow}", 1, new FlowPosition(320, 80));

    private static FlowEdgeInput Edge(string id, string from, string to, string kind = "required") => new(id, from, to, kind);

    private static string? NodeOf(LocalItem task) => FlowTaskData.NodeIdOf(task.Data);
}
