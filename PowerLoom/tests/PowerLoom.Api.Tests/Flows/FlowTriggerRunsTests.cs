using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Flows;

// Sync triggers (item Z, stage 1): what a recorded sync event starts. The handler is run directly, as the message would.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowTriggerRunsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Planner = "trigger-planner";
    private const string Reviewer = "trigger-reviewer";
    private const int BugId = 71201;
    private const int ParentId = 71202;
    private const int UnlistenedBugId = 71211;
    private const int ResumedBugId = 71212;
    private const int ThrownBugId = 71213;
    private const int FirstPr = 71301;

    private readonly FlowTestAdo _ado = new();
    private readonly List<string> _flows = [];

    public Task InitializeAsync() => SeedAsync();

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.FlowExecutions.Where(execution => _flows.Contains(execution.FlowId)).ExecuteDeleteAsync();
        await db.Flows.Where(flow => _flows.Contains(flow.Id)).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id IN ({Planner}, {Reviewer})");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task An_event_no_flow_listens_to_is_only_recorded_and_a_repeat_of_it_does_nothing()
    {
        var raised = Bug(UnlistenedBugId, "no-flow-key");

        await HandleAsync(raised);
        await HandleAsync(raised);

        var recorded = await EventsAsync(FlowTriggers.NewBug, "no-flow-key");

        Assert.Equal(FlowTriggerOutcomes.NoFlow, Assert.Single(recorded).Outcome);
        Assert.Empty(await ExecutionsOfAsync(recorded[0].Id));
        Assert.Empty(await TasksOfPbiAsync(UnlistenedBugId));
    }

    [Fact]
    public async Task A_new_bug_starts_every_flow_listening_to_it_on_the_bug_and_two_executions_on_one_pbi_do_not_collide()
    {
        var first = await SaveFlowAsync("Bug flow A", FlowTriggers.NewBug, Planner, "planning");
        var second = await SaveFlowAsync("Bug flow B", FlowTriggers.NewBug, Planner, "planning");
        var other = await SaveFlowAsync("PBI flow", FlowTriggers.NewPbi, Planner, "planning");

        await HandleAsync(Bug(BugId, $"{BugId}:abc"));

        var raised = Assert.Single(await EventsAsync(FlowTriggers.NewBug, $"{BugId}:abc"));
        var executions = await ExecutionsOfAsync(raised.Id);
        var tasks = await TasksOfPbiAsync(BugId);

        Assert.Equal(FlowTriggerOutcomes.Started, raised.Outcome);
        Assert.Equal([first, second], executions.Select(execution => execution.FlowId).Order());
        Assert.DoesNotContain(other, executions.Select(execution => execution.FlowId));
        Assert.All(executions, execution => Assert.Equal(("task", FlowStatuses.Running), (execution.TargetKind, execution.Status)));
        Assert.Equal(executions.Select(execution => execution.ItemId).Order(), tasks.Select(task => task.Id).Order());
        Assert.All(tasks, task => Assert.Equal(BugId, task.PbiId));
        // The key names the execution, so the unique (pbi, key) index lets both executions have a "start" task on the bug.
        Assert.Equal(executions.Select(execution => $"{execution.Id}:start").Order(), tasks.Select(task => KeyOf(task)).Order());
        Assert.Equal(["agent:trigger-planner", "agent:trigger-planner"], tasks.Select(task => task.Assignee));
    }

    [Fact]
    public async Task A_new_PBI_starts_every_flow_listening_to_it_on_the_PBI()
    {
        var flow = await SaveFlowAsync("New PBI flow", FlowTriggers.NewPbi, Planner, "planning");
        var payload = new SyncTriggerPayload("Wire the endpoint", "", PbiId: ParentId);

        await HandleAsync(new SyncTriggerRaised(PowerLoomHost.Vault, FlowTriggers.NewPbi, ParentId.ToString(), payload));

        var raised = Assert.Single(await EventsAsync(FlowTriggers.NewPbi, ParentId.ToString()));
        var execution = Assert.Single(await ExecutionsOfAsync(raised.Id));
        var task = Assert.Single(await TasksOfPbiAsync(ParentId));

        Assert.Equal((flow, FlowTriggerOutcomes.Started, "task", task.Id), (execution.FlowId, raised.Outcome, execution.TargetKind, execution.ItemId));
        Assert.Equal((ParentId, "flow"), (task.PbiId, JsonDocument.Parse(task.Data!).RootElement.GetProperty("createdBy").GetString()));
        Assert.DoesNotContain("New ADO Task", task.Body ?? "");
    }

    [Fact]
    public async Task A_pull_request_event_gives_each_listening_flow_its_own_review_task_with_the_review_data()
    {
        var first = await SaveFlowAsync("PR flow A", FlowTriggers.PrNewComment, Reviewer, "review");
        var second = await SaveFlowAsync("PR flow B", FlowTriggers.PrNewComment, Reviewer, "review");
        var assigned = await SaveFlowAsync("PR assigned flow", FlowTriggers.PrAssigned, Reviewer, "review");
        var payload = new SyncTriggerPayload("New comments on PR 71301", "", PrId: FirstPr, Threads: [4, 9]);

        await HandleAsync(new SyncTriggerRaised(PowerLoomHost.Vault, FlowTriggers.PrNewComment, $"{FirstPr}:4,9:abc", payload));

        var raised = Assert.Single(await EventsAsync(FlowTriggers.PrNewComment, $"{FirstPr}:4,9:abc"));
        var executions = await ExecutionsOfAsync(raised.Id);
        var tasks = await ReviewTasksAsync(executions);

        Assert.Equal(FlowTriggerOutcomes.Started, raised.Outcome);
        Assert.Equal([first, second], executions.Select(execution => execution.FlowId).Order());
        Assert.DoesNotContain(assigned, executions.Select(execution => execution.FlowId));
        Assert.All(executions, execution => Assert.Equal(("task", (int?)null), (execution.TargetKind, execution.PbiId)));
        Assert.Equal(2, tasks.Select(task => task.Id).Distinct().Count());
        Assert.All(tasks, task => Assert.Equal(("review", "agent:trigger-reviewer", ItemStatus.Open), (task.Kind, task.Assignee, task.Status)));

        using var data = JsonDocument.Parse(tasks[0].Data!);

        Assert.Equal((FirstPr, "reviewer-comments", "c1"), (data.RootElement.GetProperty("prId").GetInt32(), data.RootElement.GetProperty("trigger").GetString(), data.RootElement.GetProperty("commit").GetString()));
        Assert.Equal([4, 9], data.RootElement.GetProperty("threads").EnumerateArray().Select(thread => thread.GetInt32()));
        Assert.Equal($"{executions.Single(execution => execution.ItemId == tasks[0].Id).Id}:start", data.RootElement.GetProperty("key").GetString());
    }

    [Fact]
    public async Task A_newly_listed_pull_request_has_the_review_task_without_the_comment_threads()
    {
        await SaveFlowAsync("PR listed flow", FlowTriggers.PrAssigned, Reviewer, "review");

        await HandleAsync(new SyncTriggerRaised(PowerLoomHost.Vault, FlowTriggers.PrAssigned, $"{FirstPr + 1}", new SyncTriggerPayload("PR 71302", "", PrId: FirstPr + 1, Commit: "c1")));

        var raised = Assert.Single(await EventsAsync(FlowTriggers.PrAssigned, $"{FirstPr + 1}"));
        var task = Assert.Single(await ReviewTasksAsync(await ExecutionsOfAsync(raised.Id)));
        using var data = JsonDocument.Parse(task.Data!);

        Assert.False(data.RootElement.TryGetProperty("threads", out _));
        Assert.Equal("Review PR 71302: PR 71302", task.Title);
    }

    [Fact]
    public async Task An_event_whose_flows_cannot_start_is_recorded_as_failed_with_the_reason()
    {
        await SaveFlowAsync("Bug flow of nothing", FlowTriggers.NewBug, Planner, "planning");

        await HandleAsync(Bug(71299, "missing:1"));

        var raised = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "missing:1"));

        Assert.Equal(FlowTriggerOutcomes.Failed, raised.Outcome);
        Assert.Contains("PBI 71299 isn't in vault", raised.Detail);
        Assert.Empty(await ExecutionsOfAsync(raised.Id));
    }

    // A message retried after an unexpected failure resumes the event: the flows that started stay as they are.
    [Fact]
    public async Task A_resumed_event_runs_only_the_flows_that_have_no_execution_yet()
    {
        var first = await SaveFlowAsync("Resume flow A", FlowTriggers.NewBug, Planner, "planning");
        var second = await SaveFlowAsync("Resume flow B", FlowTriggers.NewBug, Planner, "planning");
        var raised = Bug(ResumedBugId, "resume-key");

        await HandleAsync(raised);

        var recorded = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "resume-key"));
        var before = await ExecutionsOfAsync(recorded.Id);

        // The second flow's start did not survive, and the event was left pending.
        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await db.FlowExecutions.Where(execution => execution.TriggerEventId == recorded.Id && execution.FlowId == second).ExecuteDeleteAsync();
            await db.FlowTriggerEvents.Where(row => row.Id == recorded.Id).ExecuteUpdateAsync(set => set.SetProperty(row => row.Outcome, FlowTriggerOutcomes.Pending));
        }

        await HandleAsync(raised);

        var after = await ExecutionsOfAsync(recorded.Id);

        Assert.Equal([first, second], before.Select(execution => execution.FlowId).Order());
        Assert.Equal([first, second], after.Select(execution => execution.FlowId).Order());
        Assert.Equal(before.Single(execution => execution.FlowId == first).Id, after.Single(execution => execution.FlowId == first).Id);
        Assert.Equal(FlowTriggerOutcomes.Started, Assert.Single(await EventsAsync(FlowTriggers.NewBug, "resume-key")).Outcome);

        // Started events are not resumed: a repeat does nothing.
        await HandleAsync(raised);

        Assert.Equal(2, (await ExecutionsOfAsync(recorded.Id)).Count);
    }

    // A start that really throws (a stored definition that is not one) leaves the event resumable; the flow that started stays.
    [Fact]
    public async Task A_flow_whose_start_throws_leaves_the_event_partial_and_the_retry_runs_only_that_flow()
    {
        var first = await SaveFlowAsync("Throw flow A", FlowTriggers.NewBug, Planner, "planning");
        var second = await SaveFlowAsync("Throw flow B", FlowTriggers.NewBug, Planner, "planning");
        var raised = Bug(ThrownBugId, "throw-key");
        var original = await DefinitionOfAsync(second);

        await SetDefinitionAsync(second, "\"not a definition\"");
        await Assert.ThrowsAnyAsync<Exception>(() => HandleAsync(raised));

        var recorded = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "throw-key"));

        Assert.Equal(FlowTriggerOutcomes.Partial, recorded.Outcome);
        Assert.Contains(second, recorded.Detail);
        Assert.Equal([first], (await ExecutionsOfAsync(recorded.Id)).Select(execution => execution.FlowId));

        await SetDefinitionAsync(second, original);
        await HandleAsync(raised);

        var after = await ExecutionsOfAsync(recorded.Id);

        Assert.Equal([first, second], after.Select(execution => execution.FlowId).Order());
        Assert.Equal(FlowTriggerOutcomes.Started, Assert.Single(await EventsAsync(FlowTriggers.NewBug, "throw-key")).Outcome);
    }

    // An event whose message was lost stays pending: the sweep publishes it again after a few minutes, and the handler resumes it.
    [Fact]
    public async Task The_sweep_republishes_an_event_that_stayed_pending_for_minutes_and_only_that()
    {
        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await db.Database.ExecuteSqlAsync($"insert into flow_trigger_event (vault, \"trigger\", subject_key, payload, outcome, raised_at) values ({PowerLoomHost.Vault}, {FlowTriggers.NewBug}, 'sweep-old', '{{\"title\":\"x\",\"description\":\"\",\"pbiId\":71211}}'::jsonb, 'pending', now() - interval '10 minutes'), ({PowerLoomHost.Vault}, {FlowTriggers.NewBug}, 'sweep-new', '{{\"title\":\"x\",\"description\":\"\",\"pbiId\":71211}}'::jsonb, 'pending', now())");
        }

        var entries = await new PendingTriggerCronSource(host.Host.Services.GetRequiredService<IServiceScopeFactory>()).EntriesAsync(CancellationToken.None);
        var keys = entries.Select(entry => ((SyncTriggerRaised)entry.Message).SubjectKey).ToList();

        Assert.Contains("sweep-old", keys);
        Assert.DoesNotContain("sweep-new", keys);
    }

    private async Task SetDefinitionAsync(string flowId, string definitionJson)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync($"update flow set definition = {definitionJson}::jsonb where id = {flowId}");
    }

    private async Task<string> DefinitionOfAsync(string flowId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Flows.AsNoTracking().Where(flow => flow.Id == flowId).Select(flow => flow.Definition).SingleAsync();
    }

    // Two messages for one pending event (a sweep republishing it while the first still runs, or a retry) claim it one at a time: each
    // flow starts once.
    [Fact]
    public async Task Messages_resuming_the_same_pending_event_at_once_start_each_flow_once()
    {
        var first = await SaveFlowAsync("Claim flow A", FlowTriggers.NewBug, Planner, "planning");
        var second = await SaveFlowAsync("Claim flow B", FlowTriggers.NewBug, Planner, "planning");
        var raised = Bug(ResumedBugId, "claim-key");

        await RecordPendingAsync(raised);
        await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => HandleAsync(raised)));

        var recorded = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "claim-key"));
        var executions = await ExecutionsOfAsync(recorded.Id);

        Assert.Equal([first, second], executions.Select(execution => execution.FlowId).Order());
        Assert.Equal(FlowTriggerOutcomes.Started, recorded.Outcome);
    }

    // A claim that never finished (the message died) is taken again after five minutes; a fresh one is left to the message that holds it.
    [Fact]
    public async Task A_running_event_is_left_alone_until_its_claim_is_stale()
    {
        await SaveFlowAsync("Stale claim flow", FlowTriggers.NewBug, Planner, "planning");

        var raised = Bug(ThrownBugId, "stale-key");
        var id = await RecordPendingAsync(raised);

        await SetRunningAsync(id, DateTime.UtcNow);
        await HandleAsync(raised);

        Assert.Empty(await ExecutionsOfAsync(id));

        await SetRunningAsync(id, DateTime.UtcNow.AddMinutes(-10));
        await HandleAsync(raised);

        Assert.Single(await ExecutionsOfAsync(id));
        Assert.Equal(FlowTriggerOutcomes.Started, Assert.Single(await EventsAsync(FlowTriggers.NewBug, "stale-key")).Outcome);
    }

    // A message that fails before writing an outcome gives its claim back, so the retry resumes the event (an outcome already written stays).
    [Fact]
    public async Task A_claim_is_released_to_pending_unless_the_event_has_an_outcome()
    {
        var running = await RecordPendingAsync(Bug(ThrownBugId, "release-key"));
        var finished = await RecordPendingAsync(Bug(ThrownBugId, "release-finished-key"));

        await SetRunningAsync(running, DateTime.UtcNow);
        await SetRunningAsync(finished, DateTime.UtcNow);

        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await FlowTriggerEvents.FinishAsync(db, finished, FlowTriggerOutcomes.Partial, "one threw", CancellationToken.None);
            await FlowTriggerEvents.ReleaseAsync(db, running, CancellationToken.None);
            await FlowTriggerEvents.ReleaseAsync(db, finished, CancellationToken.None);
        }

        Assert.Equal((FlowTriggerOutcomes.Pending, FlowTriggerOutcomes.Partial), (Assert.Single(await EventsAsync(FlowTriggers.NewBug, "release-key")).Outcome, Assert.Single(await EventsAsync(FlowTriggers.NewBug, "release-finished-key")).Outcome));
    }

    private async Task<long> RecordPendingAsync(SyncTriggerRaised raised)
    {
        using var scope = host.Host.Services.CreateScope();

        return (await FlowTriggerEvents.RecordAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), raised, FlowTriggerOutcomes.Pending, CancellationToken.None))!.Value;
    }

    private async Task SetRunningAsync(long id, DateTime claimedAt)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowTriggerEvents.Where(row => row.Id == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.Outcome, FlowTriggerOutcomes.Running).SetProperty(row => row.ClaimedAt, claimedAt));
    }

    private static SyncTriggerRaised Bug(int pbiId, string key) => new(PowerLoomHost.Vault, FlowTriggers.NewBug, key, new SyncTriggerPayload($"Bug {pbiId}", "", PbiId: pbiId));

    private async Task HandleAsync(SyncTriggerRaised raised)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<FlowTriggerRuns>().HandleAsync(raised, CancellationToken.None);
    }

    private async Task<string> SaveFlowAsync(string name, string trigger, string agent, string kind)
    {
        var node = new FlowNodeInput("start", "agent", agent, kind, "{kind} for {flow}", 1, new FlowPosition(0, 0));
        var saved = await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, new FlowDefinitionInput([node], []), trigger), "/api/flows").Receive<SavedFlow>();

        _flows.Add(saved!.Id);

        return saved.Id;
    }

    private async Task<List<FlowTriggerEvent>> EventsAsync(string trigger, string key)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowTriggerEvents.AsNoTracking().Where(row => row.Vault == PowerLoomHost.Vault && row.Trigger == trigger && row.SubjectKey == key).ToListAsync();
    }

    private async Task<List<FlowExecution>> ExecutionsOfAsync(long eventId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().Where(execution => execution.TriggerEventId == eventId).OrderBy(execution => execution.FlowId).ToListAsync();
    }

    private async Task<List<LocalItem>> TasksOfPbiAsync(int pbiId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().Where(item => item.PbiId == pbiId).OrderBy(item => item.Id).ToListAsync();
    }

    private async Task<List<LocalItem>> ReviewTasksAsync(List<FlowExecution> executions)
    {
        using var scope = host.Host.Services.CreateScope();
        var ids = executions.Select(execution => execution.ItemId).ToList();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().Where(item => ids.Contains(item.Id)).OrderBy(item => item.Id).ToListAsync();
    }

    private static string? KeyOf(LocalItem task)
    {
        using var data = JsonDocument.Parse(task.Data!);

        return data.RootElement.GetProperty("key").GetString();
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedAgentAsync(db, Planner, ["planning"]);
        await SeedAgentAsync(db, Reviewer, ["review"]);
        await _ado.EnableAsync(db);

        foreach (var id in new[] { BugId, ParentId, UnlistenedBugId, ResumedBugId, ThrownBugId })
            await SeedPbiAsync(db, id);

        foreach (var prId in new[] { FirstPr, FirstPr + 1 })
            await SeedPullRequestAsync(db, prId);
    }

    private static async Task SeedPbiAsync(PowerLoomDbContext db, int id)
    {
        if (!await db.WorkItems.AnyAsync(row => row.AdoId == id))
            db.WorkItems.Add(new WorkItem { AdoId = id, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = $"Trigger PBI {id}", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }

    private static async Task SeedPullRequestAsync(PowerLoomDbContext db, int id)
    {
        if (!await db.PullRequests.AnyAsync(row => row.Id == id))
            db.PullRequests.Add(new PullRequest { Id = id, Vault = PowerLoomHost.Vault, RepoId = "trigger-repo", RepoName = "Trigger", Title = $"PR {id}", SourceRef = "refs/heads/f", TargetRef = "refs/heads/main", SourceCommit = "c1", WorkItemIds = "[]", Url = "https://example.invalid", IsListed = true, Iteration = 1 });

        if (!await db.CodeReviews.AnyAsync(row => row.PrId == id))
            db.CodeReviews.Add(new CodeReview { PrId = id, Status = ReviewStatus.Active });

        await db.SaveChangesAsync();
    }

    private static Task SeedAgentAsync(PowerLoomDbContext db, string id, string[] handles)
    {
        var definition = JsonSerializer.Serialize(new { id, label = id, enabled = false, handles });

        return db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({id}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }
}
