using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Ado;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Pbis.BugBatches;
using PowerLoom.Features.Tasks.ReportBug.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Flows;

// New or changed bugs go out one batch per parent PBI, in both modes, each bug once (user decision 2026-11-09).
[Collection(PowerLoomCollection.Name)]
public sealed class BugBatchTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Planner = "batch-planner";
    private const int Parent = 53001;
    private const int OtherParent = 53002;

    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    private readonly FlowTestAdo _ado = new();
    private readonly List<string> _flows = [];

    public Task InitializeAsync() => SeedAsync();

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var parents = await db.WorkItems.Where(item => item.AdoId >= 53000 && item.AdoId < 54000).Select(item => item.AdoId).ToListAsync();
        var pbis = await db.WorkItems.Where(item => parents.Contains(item.AdoId) || (item.ParentId != null && parents.Contains(item.ParentId.Value))).Select(item => item.AdoId).ToListAsync();

        await db.FlowExecutions.Where(execution => _flows.Contains(execution.FlowId) || (execution.PbiId != null && pbis.Contains(execution.PbiId.Value))).ExecuteDeleteAsync();
        await db.Flows.Where(flow => _flows.Contains(flow.Id)).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => item.PbiId != null && pbis.Contains(item.PbiId.Value)).ExecuteDeleteAsync();
        await db.Bugs.Where(bug => pbis.Contains(bug.WorkItemId) || pbis.Contains(bug.PbiId)).ExecuteDeleteAsync();
        await db.WorkItems.Where(item => pbis.Contains(item.AdoId) && item.ParentId != null).ExecuteDeleteAsync();
        await db.WorkItems.Where(item => pbis.Contains(item.AdoId)).ExecuteDeleteAsync();
        await db.FlowTriggerEvents.Where(row => row.Vault == PowerLoomHost.Vault && row.SubjectKey.StartsWith("5300")).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Planner}");
        await SyncHandlerChoice.ResetAsync(host);
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task In_Management_the_new_bugs_of_a_parent_get_one_new_refinement_task_on_the_parent_and_a_later_bug_gets_a_later_one()
    {
        await SeedBugAsync(Parent, 53011);
        await SeedBugAsync(Parent, 53012);
        await SeedBugAsync(OtherParent, 53021);

        var first = await StartAsync(null);
        var batches = first.Sent.MessagesOf<QueueBugBatch>().ToList();
        var task = Assert.Single(await RefinementTasksAsync(Parent));
        var handled = await HandledAsync(53011);

        Assert.Equal([Parent, OtherParent], batches.Select(batch => batch.ParentId).Order());
        Assert.Equal([53011, 53012], batches.Single(batch => batch.ParentId == Parent).BugIds);
        Assert.All(first.Sent.MessagesOf<PreparePbi>(), prepare => Assert.Equal(PrepareMode.Batched, prepare.Mode));
        Assert.Contains("Bug 53011:", task.Body);
        Assert.Contains("repro 53012", task.Body);
        Assert.Equal(("batch", task.Id), (handled.Kind, handled.Batch));
        // Nothing is queued on a bug itself.
        Assert.Empty(await RefinementTasksAsync(53011));

        await SeedBugAsync(Parent, 53013);
        await StartAsync(null);

        var tasks = await RefinementTasksAsync(Parent);

        // The later bug is a group of its own: the earlier task is not touched, open or not.
        Assert.Equal(2, tasks.Count);
        Assert.DoesNotContain("Bug 53013:", tasks.Single(candidate => candidate.Id == task.Id).Body);
        Assert.Contains("Bug 53013:", tasks.Single(candidate => candidate.Id != task.Id).Body);
        // Each bug once: nothing is left to hand over.
        Assert.Empty((await StartAsync(null)).Sent.MessagesOf<QueueBugBatch>());
    }

    [Fact]
    public async Task In_Management_a_bug_that_comes_while_the_parents_batch_task_runs_gets_its_own_new_task_at_once()
    {
        await SeedBugAsync(Parent, 53031);
        await StartAsync(Parent);

        var running = Assert.Single(await RefinementTasksAsync(Parent));

        await SetStatusAsync(running.Id, ItemStatus.InProgress);
        await SeedBugAsync(Parent, 53032);

        var next = await StartAsync(Parent);
        var tasks = await RefinementTasksAsync(Parent);

        Assert.Equal([53032], Assert.Single(next.Sent.MessagesOf<QueueBugBatch>()).BugIds);
        Assert.Equal(2, tasks.Count);
        Assert.Contains("Bug 53032:", tasks.Single(task => task.Status == ItemStatus.Open).Body);
    }

    [Fact]
    public async Task In_Flow_the_new_bugs_of_a_parent_are_one_event_listing_them_and_a_later_bug_is_a_later_event_whatever_still_runs()
    {
        await SyncHandlerChoice.SetAsync(host, "ado", "flow");
        var flow = await SaveFlowAsync("Bug batch flow");

        await SeedBugAsync(Parent, 53041);
        await SeedBugAsync(Parent, 53042);

        var first = await StartAsync(Parent);
        var raised = Assert.Single(first.Sent.MessagesOf<SyncTriggerRaised>());
        var execution = Assert.Single(await ExecutionsAsync(flow));
        var task = Assert.Single(await TasksOfAsync(Parent));

        Assert.Matches($"^{Parent}:[0-9a-f]{{16}}$", raised.SubjectKey);
        Assert.Equal((Parent, FlowTriggers.NewBug), (raised.Payload.PbiId, raised.Trigger));
        Assert.Equal([53041, 53042], raised.Payload.Bugs!.Select(bug => bug.AdoId));
        Assert.Equal(("pbi", Parent), (execution.TargetKind, execution.PbiId));
        // The start nodes get the bugs in their task body: id, title and repro steps.
        Assert.Contains("Bug 53041: [BUG] bug 53041", task.Body);
        Assert.Contains("repro 53042", task.Body);
        // Each bug gets its note and nothing else: no task holds it, so it never moves to refinement.
        Assert.All(first.Sent.MessagesOf<PreparePbi>(), prepare => Assert.Equal(PrepareMode.NoteOnly, prepare.Mode));
        Assert.Equal([PipelineStatus.New, PipelineStatus.New], [await StatusAsync(53041), await StatusAsync(53042)]);
        Assert.Empty(first.Sent.MessagesOf<QueueBugBatch>());

        // The execution still runs, and a bug that comes now is simply in the next group.
        await SeedBugAsync(Parent, 53043);

        var next = await StartAsync(Parent);

        Assert.Equal([53043], Assert.Single(next.Sent.MessagesOf<SyncTriggerRaised>()).Payload.Bugs!.Select(bug => bug.AdoId));
        Assert.Empty((await StartAsync(Parent)).Sent.MessagesOf<SyncTriggerRaised>());
        await host.Host.PostJson(new { }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_bug_reported_in_PowerLoom_starts_its_parents_batch_at_once_with_the_other_waiting_bugs_and_a_retry_adds_nothing()
    {
        await SeedBugAsync(Parent, 53051);

        var request = new ReportBugRequest(Parent.ToString(), "It fails", "Steps to fail", 2, "human", "batch-retry-1");
        var session = await TrackedPostAsync(request);
        var reported = await ReportedAsync(session);
        var batch = Assert.Single(session.Sent.MessagesOf<QueueBugBatch>());
        var retry = await TrackedPostAsync(request);

        Assert.Equal([53051, reported], batch.BugIds.Order());
        Assert.All(session.Sent.MessagesOf<PreparePbi>(), prepare => Assert.Equal(PrepareMode.Batched, prepare.Mode));
        Assert.Empty(retry.Sent.MessagesOf<QueueBugBatch>());
        Assert.Single(await RefinementTasksAsync(Parent));
        Assert.Equal("batch", (await HandledAsync(reported)).Kind);
    }

    [Fact]
    public async Task A_bug_reported_by_a_task_of_a_flow_execution_is_that_executions_and_never_fires_a_trigger_or_joins_a_batch()
    {
        await SyncHandlerChoice.SetAsync(host, "ado", "flow");
        var flow = await SaveFlowAsync("Bug in flow");
        var running = await host.Host.PostJson(new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("pbi", Parent, null)), $"/api/flows/{flow}/run").Receive<FlowExecutionView>();
        var reporting = Assert.Single(await TasksOfAsync(Parent));

        var session = await TrackedPostAsync(new ReportBugRequest(Parent.ToString(), "Found by the flow", "Steps", 2, "agent:autotest", null, reporting.Id));
        var reported = await ReportedAsync(session);
        var handled = await HandledAsync(reported);

        Assert.Empty(session.Sent.MessagesOf<SyncTriggerRaised>());
        Assert.Empty(session.Sent.MessagesOf<QueueBugBatch>());
        Assert.Equal(("execution", running!.Id), (handled.Kind, handled.ExecutionId));
        Assert.Empty(await RefinementTasksAsync(Parent));

        // The same work item changes later (the sync sees new content): it is still the execution's, so still no trigger.
        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await db.WorkItems.Where(item => item.AdoId == reported).ExecuteUpdateAsync(set => set.SetProperty(item => item.ContentHash, "changed-content").SetProperty(item => item.PipelineStatus, PipelineStatus.Stale));
        }

        Assert.DoesNotContain((await StartAsync(null)).Sent.MessagesOf<SyncTriggerRaised>(), raised => raised.Payload.Bugs!.Any(bug => bug.AdoId == reported));
        await host.Host.PostJson(new { }, $"/api/flow-executions/{running.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task The_parents_status_stays_while_its_bugs_follow_the_batch_task_until_it_is_done()
    {
        await SeedBugAsync(Parent, 53061);
        await SeedBugAsync(Parent, 53062);
        await StartAsync(Parent);

        var batch = Assert.Single(await RefinementTasksAsync(Parent));

        Assert.Equal(PipelineStatus.Development, await StatusAsync(Parent));
        Assert.Equal([PipelineStatus.InProgress, PipelineStatus.InProgress], [await StatusAsync(53061), await StatusAsync(53062)]);
        Assert.Equal(["53061", "53062"], System.Text.Json.JsonDocument.Parse(batch.Data!).RootElement.GetProperty("bugs").EnumerateArray().Select(bug => bug.GetString()));

        await SetStatusAsync(batch.Id, ItemStatus.Done);

        var changed = await RecalculateBatchBugsAsync(Parent);

        Assert.Equal([53061, 53062], changed.Order());
        Assert.Equal(PipelineStatus.Development, await StatusAsync(Parent));
        Assert.Equal([PipelineStatus.ReadyForDev, PipelineStatus.ReadyForDev], [await StatusAsync(53061), await StatusAsync(53062)]);
    }

    [Fact]
    public async Task A_repeated_batch_message_hands_the_bugs_over_once_and_a_running_batch_task_is_left_alone()
    {
        await SeedBugAsync(Parent, 53071);

        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.LocalItems.Add(new LocalItem { Id = $"RT-{Parent}-900", Kind = ItemKinds.Refinement, PbiId = Parent, Vault = PowerLoomHost.Vault, Title = "Running batch", Status = ItemStatus.InProgress, Assignee = "agent:*", Data = """{"blocking":false,"bugs":["53099"]}""", HeldBy = "[]" });
            await db.SaveChangesAsync();
        }

        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(bus => bus.PublishAsync(new QueueBugBatch(PowerLoomHost.Vault, Parent, [53071])).AsTask());
        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(bus => bus.PublishAsync(new QueueBugBatch(PowerLoomHost.Vault, Parent, [53071])).AsTask());

        var open = Assert.Single(await RefinementTasksAsync(Parent), task => task.Status == ItemStatus.Open);
        var handled = await HandledAsync(53071);

        // Never left without a task: the bug is in a new batch task, prepared, and handled by it; the repeated message did nothing.
        Assert.Equal(open.Id, handled.Batch);
        Assert.Equal(PipelineStatus.InProgress, await StatusAsync(53071));
        Assert.Contains("Bug 53071:", open.Body);
    }

    [Fact]
    public async Task A_handled_bug_returns_only_when_it_is_reopened_not_when_edited()
    {
        await SyncHandlerChoice.SetAsync(host, "ado", "flow");
        await SeedBugAsync(Parent, 53081);

        var first = await StartAsync(Parent);

        await EditAsync(53081);

        var edited = await StartAsync(Parent);

        await ReopenAsync(53081);

        var reopened = await StartAsync(Parent);

        Assert.Single(first.Sent.MessagesOf<SyncTriggerRaised>());
        Assert.Empty(edited.Sent.MessagesOf<SyncTriggerRaised>());
        Assert.NotEqual(first.Sent.SingleMessage<SyncTriggerRaised>().SubjectKey, Assert.Single(reopened.Sent.MessagesOf<SyncTriggerRaised>()).SubjectKey);
    }

    // A bug batch task is not the parent's own refinement: the parent can be prepared and refined beside it (user decision 2026-11-09).
    [Fact]
    public async Task A_bug_batch_task_does_not_stand_in_for_the_parents_own_refinement()
    {
        await SeedBugAsync(Parent, 53091);
        await StartAsync(Parent);

        var batch = Assert.Single(await RefinementTasksAsync(Parent));

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var own = await PowerLoom.Domain.Tasks.AgentTasks.EnsureAsync(db, ItemKinds.Refinement, Parent, null, CancellationToken.None);
        var created = await scope.ServiceProvider.GetRequiredService<PowerLoom.Features.Tasks.CreateTask.TaskCreation>().CreateAsync(new PowerLoom.Features.Tasks.CreateTask.Models.NewTask(PowerLoomHost.Vault, "refinement", "Refine the parent", "Details", "Done when refined", Parent, []), CancellationToken.None);

        // Prepare found no refinement of the parent's own, and task_create saw none open until the first one it made.
        Assert.NotNull(own);
        Assert.NotEqual(batch.Id, own);
        Assert.False(created.Ok);
        Assert.Contains(own!, created.Problem!.Detail);
        Assert.Equal(2, (await RefinementTasksAsync(Parent)).Count);
    }

    private async Task<PipelineStatus> StatusAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().Where(item => item.AdoId == adoId).Select(item => item.PipelineStatus).SingleAsync();
    }

    private async Task<List<int>> RecalculateBatchBugsAsync(int parentId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await PowerLoom.Domain.Pbis.PbiStatusSync.RecalculateBugsOfBatchesAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), parentId, "test", CancellationToken.None);
    }

    // A text edit: the content changes, nothing else.
    private async Task EditAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.Where(item => item.AdoId == adoId).ExecuteUpdateAsync(set => set.SetProperty(item => item.ContentHash, "edited").SetProperty(item => item.Title, "[BUG] reworded"));
    }

    // The bug was reopened: it appears again, as the sync counts it.
    private async Task ReopenAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await PowerLoom.Domain.Pbis.Bugs.AppearAgainAsync(db, adoId, CancellationToken.None);
    }

    private Task<ITrackedSession> StartAsync(int? parent)
    {
        return host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<Wolverine.IMessageContext, Task>)(async _ =>
        {
            using var scope = host.Host.Services.CreateScope();

            await scope.ServiceProvider.GetRequiredService<BugBatchStarter>().StartAsync(parent, CancellationToken.None);
        }));
    }

    private Task<ITrackedSession> TrackedPostAsync(ReportBugRequest request)
    {
        return host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl("/api/bugs");
            scenario.StatusCodeShouldBeOk();
        }));
    }

    // The bug the report created: the child of the parent that is not a seeded one.
    private async Task<int> ReportedAsync(ITrackedSession session)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var ids = session.Sent.MessagesOf<PreparePbi>().Select(prepare => prepare.AdoId).ToList();

        return await db.Bugs.AsNoTracking().Where(bug => bug.PbiId == Parent && bug.Source == BugSource.Internal && ids.Contains(bug.WorkItemId)).Select(bug => bug.WorkItemId).SingleAsync();
    }

    private async Task<string> SaveFlowAsync(string name)
    {
        var node = new FlowNodeInput("start", "agent", Planner, "planning", "{kind} for {flow}", 1, new FlowPosition(0, 0));
        var saved = await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, new FlowDefinitionInput([node], []), FlowTriggers.NewBug), "/api/flows").Receive<SavedFlow>();

        _flows.Add(saved!.Id);

        return saved.Id;
    }

    private async Task<List<FlowExecution>> ExecutionsAsync(string flowId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().Where(execution => execution.FlowId == flowId).ToListAsync();
    }

    private async Task<List<LocalItem>> TasksOfAsync(int pbiId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().Where(item => item.PbiId == pbiId).OrderBy(item => item.Id).ToListAsync();
    }

    private async Task<List<LocalItem>> RefinementTasksAsync(int pbiId)
    {
        return (await TasksOfAsync(pbiId)).Where(item => item.Kind == ItemKinds.Refinement).ToList();
    }

    private async Task<(string? Kind, string? Batch, string? ExecutionId)> HandledAsync(int bugId)
    {
        using var scope = host.Host.Services.CreateScope();
        var bug = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Bugs.AsNoTracking().SingleAsync(row => row.WorkItemId == bugId);

        return (bug.HandledKind, bug.HandledBatch, bug.HandledExecutionId);
    }

    private async Task SetStatusAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Planner}, {JsonSerializer.Serialize(new { id = Planner, label = Planner, enabled = false, handles = new[] { "planning" } })}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
        await _ado.EnableAsync(db);

        foreach (var parent in new[] { Parent, OtherParent })
            await SeedParentAsync(db, parent);
    }

    private static async Task SeedParentAsync(PowerLoomDbContext db, int id)
    {
        if (!await db.WorkItems.AnyAsync(row => row.AdoId == id))
            db.WorkItems.Add(new WorkItem { AdoId = id, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = $"Batch parent {id}", AdoState = "Committed", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.Development, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }

    private async Task SeedBugAsync(int parent, int id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(new WorkItem { AdoId = id, Vault = PowerLoomHost.Vault, ParentId = parent, Type = "Task", Title = $"[BUG] bug {id}", AdoState = "New", Rev = 1, ContentHash = $"hash-{id}", DescriptionMd = $"repro {id}", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        db.Bugs.Add(new Bug { WorkItemId = id, PbiId = parent, ReportedBy = "sync", FoundIn = PipelineStatus.Development, Source = BugSource.Ado });
        await db.SaveChangesAsync();
    }
}
