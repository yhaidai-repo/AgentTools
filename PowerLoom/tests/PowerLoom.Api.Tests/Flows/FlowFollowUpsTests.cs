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
using System.Text.Json;

namespace PowerLoom.Api.Tests.Flows;

// FX-236 (2026-12-07): an agent's own follow-up task of a step's kind, made before the execution, redoes the step's work and the two
// would wait for each other. Starting an execution, or continuing its steps, cancels those follow-ups (and only those).
[Collection(PowerLoomCollection.Name)]
public sealed class FlowFollowUpsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Refiner = "flow-followups-refiner";
    private const string Refining = "followups-refining";
    private const string Looking = "followups-looking";
    private const int AdoId = 70461;
    private const string Replaced = "RT-70461-901";
    private const string PersonsOwn = "RT-70461-902";
    private const string Running = "RT-70461-903";
    private const string OtherExecutionTask = "RT-70461-904";
    private const string OtherKind = "RT-70461-905";
    private const string Blocked = "RT-70461-906";
    private const string AfterStart = "RT-70461-907";

    private readonly FlowTestAdo _ado = new();

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = JsonSerializer.Serialize(new { id = Refiner, label = Refiner, enabled = false, handles = new[] { Refining }, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Refiner}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
        await _ado.EnableAsync(db);
        db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Follow-ups PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await FlowTestExecutions.CancelActiveAsync(db);
        await db.Database.ExecuteSqlAsync($"delete from status_history where (entity_kind = 'item' and entity_id in (select id from local_item where pbi_id = {AdoId})) or (entity_kind = 'flow-execution' and entity_id in (select id from flow_execution where pbi_id = {AdoId})) or (entity_kind = 'pbi' and entity_id = {AdoId.ToString()})");
        await db.Database.ExecuteSqlAsync($"delete from local_item where pbi_id = {AdoId}");
        await db.Database.ExecuteSqlAsync($"delete from flow_execution where pbi_id = {AdoId}");
        await db.Database.ExecuteSqlAsync($"delete from work_item where ado_id = {AdoId}");
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Refiner}");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task Starting_a_flow_cancels_the_agents_open_follow_ups_of_the_steps_kind_and_leaves_every_other_task_alone()
    {
        await SeedFollowUpsAsync();

        var flow = await SaveFlowAsync("Follow-ups start");
        var execution = await RunAsync(flow.Id);
        var step = Assert.Single(await TasksOfAsync(execution.Id));
        var replaced = await LoadTaskAsync(Replaced);
        var blocked = await LoadTaskAsync(Blocked);

        Assert.Equal(ItemStatus.Cancelled, replaced.Status);
        Assert.Equal(ItemStatus.Cancelled, blocked.Status);
        Assert.Equal($"Replaced by {step.Id} of {execution.Id}: the flow's step does this work", replaced.Resolution);
        Assert.Equal(execution.Id, RetiredByOf(replaced));
        Assert.Equal("flow", await LastStatusActorAsync(Replaced));
        Assert.Equal([ItemStatus.Open, ItemStatus.InProgress, ItemStatus.Open, ItemStatus.Open], await StatusesAsync(PersonsOwn, Running, OtherExecutionTask, OtherKind));
        Assert.Equal([null, null, null, null], (await LoadTasksAsync(PersonsOwn, Running, OtherExecutionTask, OtherKind)).Select(RetiredByOf));
    }

    [Fact]
    public async Task Continuing_a_stopped_step_cancels_the_follow_ups_made_since_the_start()
    {
        var flow = await SaveFlowAsync("Follow-ups continue");
        var execution = await RunAsync(flow.Id);
        var step = Assert.Single(await TasksOfAsync(execution.Id));

        await SetStatusAsync(step.Id, ItemStatus.Cancelled);
        await AdvanceAsync(execution.Id);
        await SeedTaskAsync(AfterStart, Refining, ItemStatus.Open, """{"createdBy":"agent"}""");
        await PostRerunAsync(execution.Id);

        var retired = await LoadTaskAsync(AfterStart);

        Assert.Equal(ItemStatus.Cancelled, retired.Status);
        Assert.Equal($"Replaced by {step.Id} of {execution.Id}: the flow's step does this work", retired.Resolution);
        Assert.Equal(execution.Id, RetiredByOf(retired));
    }

    private async Task SeedFollowUpsAsync()
    {
        await SeedTaskAsync(Replaced, Refining, ItemStatus.Open, """{"createdBy":"agent"}""");
        await SeedTaskAsync(Blocked, Refining, ItemStatus.Blocked, """{"createdBy":"agent"}""");
        await SeedTaskAsync(PersonsOwn, Refining, ItemStatus.Open, """{"createdBy":"user"}""");
        await SeedTaskAsync(Running, Refining, ItemStatus.InProgress, """{"createdBy":"agent"}""");
        await SeedTaskAsync(OtherExecutionTask, Refining, ItemStatus.Open, """{"createdBy":"agent","flowNodeId":"refine"}""", "FX-followups-other");
        await SeedTaskAsync(OtherKind, Looking, ItemStatus.Open, """{"createdBy":"agent"}""");
    }

    private async Task SeedTaskAsync(string id, string kind, ItemStatus status, string data, string? flowExecution = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = kind, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = $"Task {id}", Status = status, Assignee = $"agent:{Refiner}", FlowExecutionId = flowExecution, Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private async Task<SavedFlow> SaveFlowAsync(string name)
    {
        var node = new FlowNodeInput("refine", "agent", Refiner, Refining, "{kind} for {flow}", 1, new FlowPosition(320, 80));

        return (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, new FlowDefinitionInput([node], [])), "/api/flows").Receive<SavedFlow>())!;
    }

    private Task<FlowExecutionView> RunAsync(string flowId) => FlowRunsOnPbi.RunAsync(host, flowId, new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("pbi", AdoId, null)));

    private async Task PostRerunAsync(string executionId)
    {
        await host.Host.PostJson(new RerunFlowExecutionInput(PowerLoomHost.Vault), $"/api/flow-executions/{executionId}/rerun").Receive<FlowExecutionView>();
    }

    private async Task AdvanceAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<FlowAdvancer>().AdvanceAsync(executionId, CancellationToken.None);
    }

    private async Task<List<LocalItem>> TasksOfAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await FlowExecutionTasks.LoadAllAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), executionId, CancellationToken.None);
    }

    private async Task<LocalItem> LoadTaskAsync(string id) => (await LoadTasksAsync(id)).Single();

    private async Task<List<LocalItem>> LoadTasksAsync(params string[] ids)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().Where(item => ids.Contains(item.Id)).OrderBy(item => item.Id).ToListAsync();
    }

    private async Task<List<ItemStatus>> StatusesAsync(params string[] ids) => (await LoadTasksAsync(ids)).Select(item => item.Status).ToList();

    private async Task SetStatusAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task<string?> LastStatusActorAsync(string itemId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityKind == EntityKind.Item && row.EntityId == itemId).OrderByDescending(row => row.Id).Select(row => row.Actor).FirstOrDefaultAsync();
    }

    private static string? RetiredByOf(LocalItem task) => ItemData.StringOf(task.Data, FlowFollowUps.RetiredByKey);
}
