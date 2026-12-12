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
using PowerLoom.Persistence.Reviews;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Flows;

// New or reopened bugs go out as one `ado.newBug` event per parent PBI, each bug once (user decisions 2026-11-09, 2026-11-11); a bug
// reported in PowerLoom is a linked bug work item that publishes the same event, and nothing makes a Management task.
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
        await db.AgentRuns.Where(run => run.PbiId != null && pbis.Contains(run.PbiId.Value)).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => item.PbiId != null && pbis.Contains(item.PbiId.Value)).ExecuteDeleteAsync();
        await db.Bugs.Where(bug => pbis.Contains(bug.WorkItemId) || pbis.Contains(bug.PbiId)).ExecuteDeleteAsync();
        await db.WorkItems.Where(item => pbis.Contains(item.AdoId) && item.ParentId != null).ExecuteDeleteAsync();
        await db.WorkItems.Where(item => pbis.Contains(item.AdoId)).ExecuteDeleteAsync();
        await db.PullRequests.Where(pr => pr.Id == 53901).ExecuteDeleteAsync();
        await db.FlowTriggerEvents.Where(row => row.Vault == PowerLoomHost.Vault && row.SubjectKey.StartsWith("5300")).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Planner}");
        await db.LocalItems.Where(item => item.Id == "TT-bug-other-1").ExecuteDeleteAsync();
        await db.Vaults.Where(vault => vault.Name == "bug-other-vault").ExecuteDeleteAsync();
        await SyncTestState.ResetAsync(host);
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task The_new_bugs_of_each_parent_are_one_event_each_once_and_make_no_Management_task()
    {
        await SeedBugAsync(Parent, 53011);
        await SeedBugAsync(Parent, 53012);
        await SeedBugAsync(OtherParent, 53021);

        var first = await StartAsync(null);
        var raised = first.Sent.MessagesOf<SyncTriggerRaised>().Where(message => message.Trigger == FlowTriggers.NewBug && message.Payload.PbiId is Parent or OtherParent).ToList();
        var handled = await HandledAsync(53011);

        Assert.Equal([Parent, OtherParent], raised.Select(message => message.Payload.PbiId!.Value).Order());
        Assert.Equal([53011, 53012], raised.Single(message => message.Payload.PbiId == Parent).Payload.Bugs!.Select(bug => bug.AdoId));
        Assert.All(first.Sent.MessagesOf<PreparePbi>(), prepare => Assert.Equal(PrepareMode.NoteOnly, prepare.Mode));
        Assert.Equal("batch", handled.Kind);
        // A sync makes work items and events, never agent tasks (user decision 2026-11-11): no task on the parents or on the bugs.
        Assert.Empty(await TasksOfAsync(Parent));
        Assert.Empty(await TasksOfAsync(OtherParent));
        Assert.Empty(await TasksOfAsync(53011));
        // Each bug once: nothing is left to hand over, and a later bug is an event of its own.
        Assert.DoesNotContain((await StartAsync(null)).Sent.MessagesOf<SyncTriggerRaised>(), message => message.Payload.PbiId is Parent or OtherParent);

        await SeedBugAsync(Parent, 53013);

        Assert.Equal([53013], Assert.Single((await StartAsync(null)).Sent.MessagesOf<SyncTriggerRaised>(), message => message.Payload.PbiId == Parent).Payload.Bugs!.Select(bug => bug.AdoId));
    }

    [Fact]
    public async Task In_Flow_the_new_bugs_of_a_parent_are_one_event_listing_them_and_a_later_bug_is_a_later_event_whatever_still_runs()
    {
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
        Assert.Equal(("task", task.Id, Parent), (execution.TargetKind, execution.ItemId, task.PbiId));
        // The first task, on the parent, gets the bugs in its body: id, title and repro steps.
        Assert.Contains("Bug 53041: [BUG] bug 53041", task.Body);
        Assert.Contains("repro 53042", task.Body);
        // Each bug gets its note and nothing else: no task holds it, so it never moves to refinement.
        Assert.All(first.Sent.MessagesOf<PreparePbi>(), prepare => Assert.Equal(PrepareMode.NoteOnly, prepare.Mode));
        Assert.Equal([PipelineStatus.New, PipelineStatus.New], [await StatusAsync(53041), await StatusAsync(53042)]);

        // The execution still runs, and a bug that comes now is simply in the next group.
        await SeedBugAsync(Parent, 53043);

        var next = await StartAsync(Parent);

        Assert.Equal([53043], Assert.Single(next.Sent.MessagesOf<SyncTriggerRaised>()).Payload.Bugs!.Select(bug => bug.AdoId));
        Assert.Empty((await StartAsync(Parent)).Sent.MessagesOf<SyncTriggerRaised>());
        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{execution.Id}/cancel").Receive<FlowExecutionView>();
    }

    [Fact]
    public async Task A_bug_reported_in_PowerLoom_is_a_bug_work_item_published_at_once_with_the_other_waiting_bugs_and_a_retry_adds_nothing()
    {
        await SeedBugAsync(Parent, 53051);

        var request = new ReportBugRequest(Parent.ToString(), "It fails", "Steps to fail", 2, "human", "batch-retry-1");
        var session = await TrackedPostAsync(request);
        var reported = await ReportedAsync(session);
        var raised = Assert.Single(session.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.NewBug && message.Payload.PbiId == Parent);
        var retry = await TrackedPostAsync(request);
        var item = await WorkItemAsync(reported);

        Assert.Equal([53051, reported], raised.Payload.Bugs!.Select(bug => bug.AdoId).Order());
        Assert.Equal(("Bug", WorkItemSource.Local, Parent, "It fails"), (item.Type, item.Source, item.ParentId, item.Title));
        Assert.All(session.Sent.MessagesOf<PreparePbi>(), prepare => Assert.Equal(PrepareMode.NoteOnly, prepare.Mode));
        Assert.DoesNotContain(retry.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.NewBug);
        Assert.Empty(await TasksOfAsync(Parent));
        Assert.Equal("batch", (await HandledAsync(reported)).Kind);
    }

    // The same report within a day is one bug, from whoever sends it; a changed field is a new report, never a conflict.
    [Fact]
    public async Task The_same_report_within_a_day_returns_the_same_bug_and_a_changed_field_is_a_new_report()
    {
        var report = new ReportBugRequest(Parent.ToString(), "Same words", "Same steps", 2, "human");
        var first = await ReportedAsync(await TrackedPostAsync(report));
        var again = await TrackedPostAsync(report with { Actor = "someone else" });
        var priority = await ReportedAsync(await TrackedPostAsync(report with { Priority = 1 }));
        var identified = await ReportedAsync(await TrackedPostAsync(report with { Title = "Other words", ClientRequestId = "agent:task-a" }));
        var sameIdentity = await TrackedPostAsync(report with { Title = "Other words", ClientRequestId = "agent:task-a" });

        Assert.Empty(again.Sent.MessagesOf<SyncTriggerRaised>());
        Assert.NotEqual(first, priority);
        Assert.NotEqual(first, identified);
        Assert.Empty(sameIdentity.Sent.MessagesOf<SyncTriggerRaised>());
        Assert.Equal(3, (await TasksAndBugsAsync()).Count);

        // After a day the same words are a new report.
        await AgeReceiptsAsync();

        var later = await ReportedAsync(await TrackedPostAsync(report));

        Assert.NotEqual(first, later);
    }

    [Fact]
    public async Task A_bug_reported_by_a_Management_task_is_linked_to_the_task_its_run_and_the_pull_request_and_publishes_the_event()
    {
        await SeedPullRequestAsync(53901);
        var taskId = await SeedTaskAsync(Parent, ItemKinds.Review, """{"prId":53901,"commit":"c1"}""");
        var runId = await SeedRunAsync(Parent, taskId);

        var session = await TrackedPostAsync(new ReportBugRequest(Parent.ToString(), "Found in review", "Steps", 2, "agent:review", null, taskId));
        var reported = await ReportedAsync(session);
        var bug = await BugAsync(reported);

        Assert.Equal((taskId, runId, 53901, (string?)null), (bug.ReportedTaskId, bug.ReportedRunId, bug.PrId, bug.HandledExecutionId));
        Assert.Equal(reported, Assert.Single(Assert.Single(session.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.NewBug && message.Payload.PbiId == Parent).Payload.Bugs!).AdoId);
        // The reporting task stays the only task there is: the report makes no refinement task.
        Assert.Equal([taskId], (await TasksOfAsync(Parent)).Select(task => task.Id));
    }

    [Fact]
    public async Task A_run_the_reporter_names_is_the_bugs_run_but_only_when_it_is_a_run_of_the_task()
    {
        var taskId = await SeedTaskAsync(Parent, ItemKinds.Test, "{}");
        var otherTask = await SeedTaskAsync(OtherParent, ItemKinds.Test, "{}", "RT-53002-700");
        var first = await SeedRunAsync(Parent, taskId);
        var latest = await SeedRunAsync(Parent, taskId);
        var foreign = await SeedRunAsync(OtherParent, otherTask);

        var named = await BugAsync(await ReportedAsync(await TrackedPostAsync(new ReportBugRequest(Parent.ToString(), "Named run", "Steps", 2, "agent:test", null, taskId, first))));
        var latestRun = await BugAsync(await ReportedAsync(await TrackedPostAsync(new ReportBugRequest(Parent.ToString(), "Latest run", "Steps", 2, "agent:test", null, taskId))));
        var notTheTasks = await BugAsync(await ReportedAsync(await TrackedPostAsync(new ReportBugRequest(Parent.ToString(), "Foreign run", "Steps", 2, "agent:test", null, taskId, foreign))));

        Assert.Equal([first, latest, null], [named.ReportedRunId, latestRun.ReportedRunId, notTheTasks.ReportedRunId]);
    }

    [Fact]
    public async Task A_reporting_task_of_another_vault_links_nothing()
    {
        await AddVaultAsync("bug-other-vault");

        // A task of a PBI takes the PBI's vault; one without a PBI keeps its own.
        var taskId = await SeedTaskAsync(null, ItemKinds.Test, "{}", "TT-bug-other-1", "bug-other-vault");
        var bug = await BugAsync(await ReportedAsync(await TrackedPostAsync(new ReportBugRequest(Parent.ToString(), "Other vault", "Steps", 2, "agent:test", null, taskId))));

        Assert.Equal((null, null), (bug.ReportedTaskId, bug.ReportedRunId));
    }

    [Fact]
    public async Task A_bug_reported_with_an_unknown_task_is_linked_to_nothing_but_the_parent()
    {
        var session = await TrackedPostAsync(new ReportBugRequest(Parent.ToString(), "No such task", "Steps", 2, "agent:review", null, "RT-0-0"));
        var bug = await BugAsync(await ReportedAsync(session));

        Assert.Equal((null, null, null, null), (bug.ReportedTaskId, bug.ReportedRunId, bug.PrId, bug.HandledExecutionId));
        Assert.Equal(Parent, bug.PbiId);
    }

    [Fact]
    public async Task A_bug_reported_by_a_task_of_a_flow_execution_is_that_executions_and_never_fires_a_trigger_or_joins_a_batch()
    {
        var flow = await SaveFlowAsync("Bug in flow");
        var running = await FlowRunsOnPbi.RunAsync(host, flow, new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("pbi", Parent, null)));
        var reporting = Assert.Single(await TasksOfAsync(Parent));

        var session = await TrackedPostAsync(new ReportBugRequest(Parent.ToString(), "Found by the flow", "Steps", 2, "agent:autotest", null, reporting.Id));
        var reported = await ReportedAsync(session);
        var handled = await HandledAsync(reported);

        var bug = await BugAsync(reported);

        Assert.Empty(session.Sent.MessagesOf<SyncTriggerRaised>());
        Assert.Equal(("execution", running!.Id), (handled.Kind, handled.ExecutionId));
        // Linked to the task that found it and to the execution, and no event: the flow handles it.
        Assert.Equal((reporting.Id, running.Id), (bug.ReportedTaskId, bug.HandledExecutionId));
        Assert.Empty(await RefinementTasksAsync(Parent));

        // The same work item changes later (the sync sees new content): it is still the execution's, so still no trigger.
        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await db.WorkItems.Where(item => item.AdoId == reported).ExecuteUpdateAsync(set => set.SetProperty(item => item.ContentHash, "changed-content").SetProperty(item => item.PipelineStatus, PipelineStatus.Stale));
        }

        Assert.DoesNotContain((await StartAsync(null)).Sent.MessagesOf<SyncTriggerRaised>(), raised => raised.Payload.Bugs!.Any(bug => bug.AdoId == reported));
        await host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{running.Id}/cancel").Receive<FlowExecutionView>();
    }

    // A report and a sync, or two reports, racing for one parent hand every bug over once: the eligible bugs are read again under the
    // parent's lock.
    [Fact]
    public async Task Starts_racing_for_one_parent_publish_each_bug_once()
    {
        await SeedBugAsync(Parent, 53101);
        await SeedBugAsync(Parent, 53102);

        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<Wolverine.IMessageContext, Task>)(async _ =>
        {
            await Task.WhenAll(Enumerable.Range(0, 5).Select(async _ =>
            {
                using var scope = host.Host.Services.CreateScope();

                await scope.ServiceProvider.GetRequiredService<BugBatchStarter>().StartAsync(Parent, CancellationToken.None);
            }));
        }));

        var events = session.Sent.MessagesOf<SyncTriggerRaised>().Where(message => message.Trigger == FlowTriggers.NewBug && message.Payload.PbiId == Parent).ToList();

        Assert.Equal([53101, 53102], Assert.Single(events).Payload.Bugs!.Select(bug => bug.AdoId).Order());
    }

    [Fact]
    public async Task Reports_racing_for_one_parent_publish_every_bug_exactly_once_across_their_events()
    {
        await SeedBugAsync(Parent, 53111);

        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => Task.WhenAll(Enumerable.Range(0, 4).Select(n => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new ReportBugRequest(Parent.ToString(), $"Raced {n}", "Steps", 2, "human", $"race-{n}")).ToUrl("/api/bugs");
            scenario.StatusCodeShouldBeOk();
        }))));

        var published = session.Sent.MessagesOf<SyncTriggerRaised>().Where(message => message.Trigger == FlowTriggers.NewBug && message.Payload.PbiId == Parent).SelectMany(message => message.Payload.Bugs!.Select(bug => bug.AdoId)).ToList();

        Assert.Equal(5, published.Count);
        Assert.Equal(5, published.Distinct().Count());
        Assert.Contains(53111, published);
    }

    [Fact]
    public async Task A_handled_bug_returns_only_when_it_is_reopened_not_when_edited()
    {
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

    private async Task<PipelineStatus> StatusAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().Where(item => item.AdoId == adoId).Select(item => item.PipelineStatus).SingleAsync();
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

    private async Task<WorkItem> WorkItemAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().SingleAsync(item => item.AdoId == adoId);
    }

    private async Task<Bug> BugAsync(int bugId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Bugs.AsNoTracking().SingleAsync(row => row.WorkItemId == bugId);
    }

    private async Task SeedPullRequestAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.PullRequests.Add(new PullRequest { Id = prId, Vault = PowerLoomHost.Vault, RepoId = "r", RepoName = "repo", Title = "A PR", SourceRef = "refs/heads/a", TargetRef = "refs/heads/main", SourceCommit = "c1", WorkItemIds = "[]", Url = "https://x", Origin = PullRequestOrigin.Sync, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    private async Task<List<int>> TasksAndBugsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Bugs.AsNoTracking().Where(bug => bug.PbiId == Parent && bug.Source == BugSource.Internal).Select(bug => bug.WorkItemId).ToListAsync();
    }

    private async Task AgeReceiptsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync($"update bug_report_receipt set created_at = now() - interval '25 hours'");
    }

    private async Task AddVaultAsync(string name)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.Vaults.Add(new Vault { Name = name, Features = "{}" });
        await db.SaveChangesAsync();
    }

    private async Task<string> SeedTaskAsync(int? pbiId, string kind, string data, string? id = null, string vault = PowerLoomHost.Vault)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        id ??= $"RT-{pbiId}-700";

        db.LocalItems.Add(new LocalItem { Id = id, Kind = kind, PbiId = pbiId, Vault = vault, Title = "Reporting task", Status = ItemStatus.InProgress, Assignee = "agent:review", Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();

        return id;
    }

    private async Task<long> SeedRunAsync(int pbiId, string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var run = new AgentRun { PbiId = pbiId, ItemId = taskId, Stage = "review", Outcome = RunOutcome.Running };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();

        return run.Id;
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
