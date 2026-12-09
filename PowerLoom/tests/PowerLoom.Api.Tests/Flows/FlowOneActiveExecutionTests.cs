using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Configurations;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Flows;

// One active flow execution per PBI and per task target (user rule 2026-11-12): a start that breaks it is refused with the running
// FX-<n>, from any flow and any way of starting; a task that belongs to the PBI counts for it. The agent is disabled, so the tasks
// stay open and the tests end them as the runner would.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowOneActiveExecutionTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Worker = "one-active-worker";
    private const string Work = "one-active-work";
    private const int AdoId = 70421;
    private const int RacedAdoId = 70422;
    private const string PbiTaskId = "OA-70421-001";
    private const string LooseTaskId = "OA-LOOSE-001";
    private const string InsertedPrefix = "FX-OA-";

    private readonly FlowTestAdo _ado = new();

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedAgentAsync(db);
        await _ado.EnableAsync(db);
        await SeedPbiAsync(db, AdoId);
        await SeedPbiAsync(db, RacedAdoId);
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        // The rows the tests insert by hand hold no real definition, which other tests' SQL over every execution would trip on.
        await db.FlowExecutions.Where(execution => execution.Id.StartsWith(InsertedPrefix)).ExecuteDeleteAsync();
        await FlowTestExecutions.CancelActiveAsync(db);
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Worker}");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task A_second_run_on_the_same_PBI_is_refused_from_any_flow_and_names_the_running_execution()
    {
        var first = await SaveFlowAsync("Same PBI A");
        var other = await SaveFlowAsync("Same PBI B");
        var running = await RunAsync(first.Id, NewTaskOn(AdoId));
        var tasks = await TaskCountOfPbiAsync(AdoId);

        var again = await RefusedAsync($"/api/flows/{first.Id}/run", Run(NewTaskOn(AdoId)), 409);
        var fromOther = await RefusedAsync($"/api/flows/{other.Id}/run", Run(NewTaskOn(AdoId)), 409);

        Assert.Equal($"{running.Id} (flow \"Same PBI A\") is still active on PBI {AdoId}: a PBI has one active flow execution at a time, across all flows. Let {running.Id} finish or cancel it, then start again.", again);
        Assert.Equal(again, fromOther);
        Assert.Equal([running.Id], await ActiveOnPbiAsync(AdoId));
        Assert.Equal(tasks, await TaskCountOfPbiAsync(AdoId));
    }

    [Fact]
    public async Task A_task_that_belongs_to_a_PBI_with_an_active_execution_is_refused_and_holds_the_PBI_itself()
    {
        var flow = await SaveFlowAsync("PBI and its task");

        await SeedTaskAsync(PbiTaskId, AdoId);

        var onPbi = await RunAsync(flow.Id, NewTaskOn(AdoId));

        Assert.Contains($"{onPbi.Id} (flow \"PBI and its task\") is still active on PBI {AdoId}", await RefusedAsync($"/api/flows/{flow.Id}/run", Run(TaskTarget(PbiTaskId)), 409));
        Assert.Null((await LoadTaskAsync(PbiTaskId)).FlowExecutionId);

        await CancelAsync(onPbi.Id);

        var onTask = await RunAsync(flow.Id, TaskTarget(PbiTaskId));
        var saved = await LoadExecutionAsync(onTask.Id);

        Assert.Equal((PbiTaskId, (int?)AdoId, (int?)AdoId, (int?)AdoId), (onTask.ItemId, onTask.PbiId, saved.PbiId, saved.TargetPbiId));
        Assert.Contains($"{onTask.Id} (flow \"PBI and its task\") is still active on PBI {AdoId}", await RefusedAsync($"/api/flows/{flow.Id}/run", Run(NewTaskOn(AdoId)), 409));
    }

    [Fact]
    public async Task A_second_run_on_the_same_task_without_a_PBI_is_refused()
    {
        var flow = await SaveFlowAsync("Same task");

        await SeedTaskAsync(LooseTaskId, null);

        var running = await RunAsync(flow.Id, TaskTarget(LooseTaskId));

        Assert.Equal($"{running.Id} (flow \"Same task\") is still active on task {LooseTaskId}: a task has one active flow execution at a time, across all flows. Let {running.Id} finish or cancel it, then start again.", await RefusedAsync($"/api/flows/{flow.Id}/run", Run(TaskTarget(LooseTaskId)), 409));

        var saved = await LoadExecutionAsync(running.Id);

        Assert.Equal(((int?)null, (int?)null, (int?)null), (running.PbiId, saved.PbiId, saved.TargetPbiId));
    }

    [Fact]
    public async Task A_run_after_the_first_is_cancelled_or_done_starts()
    {
        var flow = await SaveFlowAsync("After the first");
        var cancelled = await RunAsync(flow.Id, NewTaskOn(AdoId));

        await CancelAsync(cancelled.Id);

        var done = await RunAsync(flow.Id, NewTaskOn(AdoId));

        await EndTaskAsync(done.ItemId!);
        await AdvanceAsync(done.Id);

        var third = await RunAsync(flow.Id, NewTaskOn(AdoId));

        Assert.Equal([FlowStatuses.Cancelled, FlowStatuses.Done, FlowStatuses.Running], new[] { (await LoadExecutionAsync(cancelled.Id)).Status, (await LoadExecutionAsync(done.Id)).Status, (await LoadExecutionAsync(third.Id)).Status });
        Assert.Equal([third.Id], await ActiveOnPbiAsync(AdoId));
    }

    [Fact]
    public async Task Start_over_and_rerun_go_on_only_when_no_other_execution_is_active_on_the_target()
    {
        var first = await SaveFlowAsync("Rerun when free A");
        var other = await SaveFlowAsync("Rerun when free B");
        var stopped = await RunAsync(first.Id, NewTaskOn(AdoId));

        await CancelAsync(stopped.Id);

        var holder = await RunAsync(other.Id, NewTaskOn(AdoId));
        var holds = $"{holder.Id} (flow \"Rerun when free B\") is still active on PBI {AdoId}";

        Assert.Contains(holds, await RefusedAsync($"/api/flow-executions/{stopped.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault), 409));
        Assert.Contains(holds, await RefusedAsync($"/api/flow-executions/{stopped.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault), 409));
        Assert.Equal((FlowStatuses.Cancelled, ItemStatus.Cancelled), ((await LoadExecutionAsync(stopped.Id)).Status, (await LoadTaskAsync(stopped.ItemId!)).Status));
        Assert.Equal([holder.Id], await ActiveOnPbiAsync(AdoId));

        await CancelAsync(holder.Id);

        var rerun = await PostAsync<FlowExecutionView>($"/api/flow-executions/{stopped.Id}/rerun", new RerunFlowExecutionInput(PowerLoomHost.Vault));
        var startedOver = await PostAsync<FlowExecutionView>($"/api/flow-executions/{stopped.Id}/start-over", new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true));

        Assert.Equal((FlowStatuses.Running, FlowStatuses.Running), (rerun.Status, startedOver.Status));
        Assert.Equal([startedOver.Id], await ActiveOnPbiAsync(AdoId));
    }

    [Fact]
    public async Task Starts_racing_for_one_PBI_leave_one_execution()
    {
        var flow = await SaveFlowAsync("Raced PBI");
        var outcomes = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => RunInScopeAsync(flow.Id, NewTaskOn(RacedAdoId))));
        var winner = Assert.Single(outcomes, outcome => outcome.Ok).Value!;

        Assert.All(outcomes.Where(outcome => outcome.Problem is not null), outcome => Assert.Equal((409, true), (outcome.Problem!.Status, outcome.Problem.Detail.StartsWith($"{winner.Id} (flow \"Raced PBI\") is still active on PBI {RacedAdoId}"))));
        Assert.Equal([winner.Id], await ActiveOnPbiAsync(RacedAdoId));
        Assert.Equal(1, await TaskCountOfPbiAsync(RacedAdoId));
    }

    // The check can't see an execution another transaction has not committed yet; the index makes the start wait for it and refuses
    // the start once it commits, and the refusal still names the execution that won.
    [Fact]
    public async Task A_start_that_loses_the_race_at_the_index_is_refused_with_the_winner()
    {
        var flow = await SaveFlowAsync("Lost at the index");

        using var scope = host.Host.Services.CreateScope();
        var competitor = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await competitor.Database.BeginTransactionAsync();

        await InsertActiveExecutionAsync(competitor, "FX-OA-RACE-1", flow.Id, AdoId, null);

        var start = RunInScopeAsync(flow.Id, NewTaskOn(AdoId));

        await WaitForABlockedWriteAsync();
        await transaction.CommitAsync();

        var lost = await start;

        var problem = Assert.IsType<Problem>(lost.Problem);

        Assert.Equal(409, problem.Status);
        Assert.StartsWith($"FX-OA-RACE-1 (flow \"Lost at the index\") is still active on PBI {AdoId}", problem.Detail);
        Assert.Equal(["FX-OA-RACE-1"], await ActiveOnPbiAsync(AdoId));
    }

    [Fact]
    public async Task The_database_refuses_a_second_active_execution_on_a_PBI_or_a_task_and_leaves_finished_ones_alone()
    {
        var flow = await SaveFlowAsync("Database guard");
        var running = await RunAsync(flow.Id, NewTaskOn(AdoId));

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        var onPbi = await Assert.ThrowsAsync<PostgresException>(() => InsertActiveExecutionAsync(db, "FX-OA-GUARD-1", flow.Id, AdoId, null));
        var onTask = await Assert.ThrowsAsync<PostgresException>(() => InsertActiveExecutionAsync(db, "FX-OA-GUARD-2", flow.Id, null, running.ItemId));

        await db.Database.ExecuteSqlAsync($"INSERT INTO flow_execution (id, flow_id, flow_version, definition, vault, target_kind, target_pbi_id, item_id, target_item_id, status) VALUES ('FX-OA-GUARD-3', {flow.Id}, 1, '{{}}'::jsonb, {PowerLoomHost.Vault}, 'task', {AdoId}, {running.ItemId}, {running.ItemId}, 'done')");

        Assert.Equal((FlowExecutionIndexes.ActivePbi, FlowExecutionIndexes.ActiveItem), (onPbi.ConstraintName, onTask.ConstraintName));
        Assert.Equal([running.Id], await ActiveOnPbiAsync(AdoId));
    }

    private static Task InsertActiveExecutionAsync(PowerLoomDbContext db, string id, string flowId, int? pbiId, string? itemId)
    {
        return db.Database.ExecuteSqlAsync($"INSERT INTO flow_execution (id, flow_id, flow_version, definition, vault, target_kind, target_pbi_id, item_id, target_item_id, status) VALUES ({id}, {flowId}, 1, '{{}}'::jsonb, {PowerLoomHost.Vault}, 'task', {pbiId}, {itemId}, {itemId}, 'running')");
    }

    // Until a backend waits for a lock (the start's insert, held by the competitor's uncommitted row), within a few seconds.
    private async Task WaitForABlockedWriteAsync()
    {
        var deadline = DateTime.UtcNow.AddSeconds(10);
        var blocked = 0;

        do
        {
            await Task.Delay(50);
            blocked = await BlockedBackendsAsync();
        }
        while (blocked == 0 && DateTime.UtcNow < deadline);

        Assert.True(blocked > 0, "The start never waited for the competitor's row.");
    }

    private async Task<int> BlockedBackendsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM pg_locks WHERE NOT granted").SingleAsync();
    }

    private async Task<Outcome<FlowExecution>> RunInScopeAsync(string flowId, FlowTargetInput target)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<FlowExecutions>().RunAsync(flowId, Run(target), CancellationToken.None);
    }

    private async Task<FlowExecutionView> RunAsync(string flowId, FlowTargetInput target)
    {
        return await PostAsync<FlowExecutionView>($"/api/flows/{flowId}/run", Run(target));
    }

    private Task CancelAsync(string executionId)
    {
        return PostAsync<FlowExecutionView>($"/api/flow-executions/{executionId}/cancel", new { vault = PowerLoomHost.Vault });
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

    private async Task<SavedFlow> SaveFlowAsync(string name)
    {
        var node = new FlowNodeInput("work", "agent", Worker, Work, "{kind} for {flow}", 1, new FlowPosition(0, 0));

        return (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, new FlowDefinitionInput([node], [])), "/api/flows").Receive<SavedFlow>())!;
    }

    private async Task AdvanceAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<FlowAdvancer>().AdvanceAsync(executionId, CancellationToken.None);
    }

    private async Task EndTaskAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.AgentRuns.Add(new AgentRun { PbiId = AdoId, ItemId = taskId, Stage = Worker, Outcome = RunOutcome.Success, EndedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        await db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Done));
    }

    private async Task<List<string>> ActiveOnPbiAsync(int pbiId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().Where(row => row.TargetPbiId == pbiId && row.Status == FlowStatuses.Running).OrderBy(row => row.Id).Select(row => row.Id).ToListAsync();
    }

    // The flow tasks of the PBI: a refused start leaves no task of its own behind.
    private async Task<int> TaskCountOfPbiAsync(int pbiId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.CountAsync(item => item.PbiId == pbiId && item.Kind == Work);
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

    private async Task SeedTaskAsync(string id, int? pbiId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (!await db.LocalItems.AnyAsync(item => item.Id == id))
            db.LocalItems.Add(new LocalItem { Id = id, Kind = "planning", PbiId = pbiId, Vault = PowerLoomHost.Vault, Title = $"Task {id}", Body = "Do it", Status = ItemStatus.Open, Assignee = "agent:*", Data = """{"createdBy":"user","repos":[]}""", HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private static async Task SeedPbiAsync(PowerLoomDbContext db, int id)
    {
        if (!await db.WorkItems.AnyAsync(row => row.AdoId == id))
            db.WorkItems.Add(new WorkItem { AdoId = id, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = $"One active PBI {id}", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }

    private static Task SeedAgentAsync(PowerLoomDbContext db)
    {
        var definition = JsonSerializer.Serialize(new { id = Worker, label = Worker, enabled = false, handles = new[] { Work }, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        return db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Worker}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private static RunFlowInput Run(FlowTargetInput target) => new(PowerLoomHost.Vault, target);

    private static FlowTargetInput NewTaskOn(int pbiId) => new("new-task", pbiId, null, "Do the work", "Details");

    private static FlowTargetInput TaskTarget(string itemId) => new("task", null, itemId);
}
