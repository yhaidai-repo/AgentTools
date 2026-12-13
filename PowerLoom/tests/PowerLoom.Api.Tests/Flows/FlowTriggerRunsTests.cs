using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.Domain.Reviews;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Infrastructure.Scheduling;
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
    private const int WaitPr = 71303;
    private const int OtherWaitPr = 71304;
    private const int CrowdPbiId = 71215;
    private const string CrowdPrefix = "crowd-";

    private readonly FlowTestAdo _ado = new();
    private readonly List<string> _flows = [];

    public Task InitializeAsync() => SeedAsync();

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        // The host's own sweep would run these again in later tests: the hand-made ones, and those waiting for this class's executions.
        await db.FlowTriggerEvents.Where(row => row.SubjectKey.StartsWith(CrowdPrefix) || row.SubjectKey.StartsWith("sweep-")).ExecuteDeleteAsync();
        await db.FlowTriggerEvents.Where(row => row.Trigger == FlowTriggers.PrNewComment && (row.SubjectKey.StartsWith("71303:") || row.SubjectKey.StartsWith("71304:"))).ExecuteDeleteAsync();
        await db.FlowTriggerEvents.Where(row => row.Outcome == FlowTriggerOutcomes.Waiting && db.FlowExecutions.Any(execution => execution.Id == row.WaitingFor && _flows.Contains(execution.FlowId))).ExecuteDeleteAsync();
        await db.FlowExecutions.Where(execution => _flows.Contains(execution.FlowId)).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => item.Kind == "review" && (item.Id.StartsWith("CR-71303-") || item.Id.StartsWith("CR-71304-"))).ExecuteDeleteAsync();
        await db.CodeReviews.Where(review => review.PrId == WaitPr || review.PrId == OtherWaitPr).ExecuteDeleteAsync();
        await db.PullRequests.Where(pr => pr.Id == WaitPr || pr.Id == OtherWaitPr).ExecuteDeleteAsync();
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

    // One active execution per PBI (user rule 2026-11-12): the first listening flow starts, the next one waits for it, and the sweep runs
    // the event again once that execution has ended.
    [Fact]
    public async Task A_new_bug_starts_every_flow_listening_to_it_on_the_bug_one_after_another()
    {
        var first = await SaveFlowAsync("Bug flow A", FlowTriggers.NewBug, Planner, "planning");
        var second = await SaveFlowAsync("Bug flow B", FlowTriggers.NewBug, Planner, "planning");
        var other = await SaveFlowAsync("PBI flow", FlowTriggers.NewPbi, Planner, "planning");
        var raised = Bug(BugId, $"{BugId}:abc");

        await HandleAsync(raised);

        var waiting = Assert.Single(await EventsAsync(FlowTriggers.NewBug, $"{BugId}:abc"));
        var started = Assert.Single(await ExecutionsOfAsync(waiting.Id));

        Assert.Equal((FlowTriggerOutcomes.Waiting, first, started.Id), (waiting.Outcome, started.FlowId, waiting.WaitingFor));
        Assert.Contains($"{second}: {started.Id} (flow \"Bug flow A\") is still active on PBI {BugId}", waiting.Detail);
        Assert.Single(await TasksOfPbiAsync(BugId));
        Assert.DoesNotContain(raised.SubjectKey, await SweepKeysAsync());

        await HandleAsync(raised);

        Assert.Single(await ExecutionsOfAsync(waiting.Id));

        await CancelAsync(started.Id);

        Assert.Contains(raised.SubjectKey, await SweepKeysAsync());

        await HandleAsync(raised);

        var finished = Assert.Single(await EventsAsync(FlowTriggers.NewBug, $"{BugId}:abc"));
        var executions = await ExecutionsOfAsync(finished.Id);
        var tasks = await TasksOfPbiAsync(BugId);

        Assert.Equal((FlowTriggerOutcomes.Started, (string?)null, (string?)null, (DateTime?)null), (finished.Outcome, finished.Detail, finished.WaitingFor, finished.WaitingSince));
        Assert.Equal([first, second], executions.Select(execution => execution.FlowId).Order());
        Assert.DoesNotContain(other, executions.Select(execution => execution.FlowId));
        Assert.Equal([("task", FlowStatuses.Cancelled, (int?)BugId, (int?)BugId), ("task", FlowStatuses.Running, (int?)BugId, (int?)BugId)], executions.Select(execution => (execution.TargetKind, execution.Status, execution.PbiId, execution.TargetPbiId)));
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
    public async Task A_second_pull_request_event_waits_while_the_same_flow_reviews_the_pull_request_and_starts_when_it_ends()
    {
        var flow = await SaveFlowAsync("PR one-by-one flow", FlowTriggers.PrNewComment, Reviewer, "review");
        var first = CommentsOn(WaitPr, "4:a", [4]);
        var second = CommentsOn(WaitPr, "9:b", [9]);

        await HandleAsync(first);
        await HandleAsync(second);

        var started = Assert.Single(await ExecutionsOfAsync(Assert.Single(await EventsAsync(first.Trigger, first.SubjectKey)).Id));
        var waiting = Assert.Single(await EventsAsync(second.Trigger, second.SubjectKey));

        Assert.Equal((flow, FlowTriggerOutcomes.Waiting, started.Id), (started.FlowId, waiting.Outcome, waiting.WaitingFor));
        Assert.Contains($"{flow}: {started.Id} (flow \"PR one-by-one flow\") is still reviewing PR {WaitPr}: this flow's PR events run one after another.", waiting.Detail);
        Assert.Empty(await ExecutionsOfAsync(waiting.Id));
        Assert.Single(await ReviewTasksOfPullRequestAsync(WaitPr));

        await CancelAsync(started.Id);
        await HandleAsync(second);

        var finished = Assert.Single(await EventsAsync(second.Trigger, second.SubjectKey));
        var resumed = Assert.Single(await ExecutionsOfAsync(finished.Id));

        Assert.Equal((FlowTriggerOutcomes.Started, (string?)null, flow), (finished.Outcome, finished.WaitingFor, resumed.FlowId));
        Assert.Equal(2, (await ReviewTasksOfPullRequestAsync(WaitPr)).Count);
    }

    [Fact]
    public async Task A_pull_request_event_of_another_pull_request_starts_at_once()
    {
        await SaveFlowAsync("PR other pull request flow", FlowTriggers.PrNewComment, Reviewer, "review");
        var first = CommentsOn(WaitPr, "4:c", [4]);
        var other = CommentsOn(OtherWaitPr, "4:d", [4]);

        await HandleAsync(first);
        await HandleAsync(other);

        var started = Assert.Single(await EventsAsync(other.Trigger, other.SubjectKey));

        Assert.Equal(FlowTriggerOutcomes.Started, started.Outcome);
        Assert.Single(await ExecutionsOfAsync(started.Id));
        Assert.Single(await ReviewTasksOfPullRequestAsync(OtherWaitPr));
    }

    [Fact]
    public async Task A_flow_reviewing_the_pull_request_does_not_hold_back_another_flow_of_the_same_trigger()
    {
        var busy = await SaveFlowAsync("PR busy flow", FlowTriggers.PrNewComment, Reviewer, "review");

        await HandleAsync(CommentsOn(WaitPr, "4:e", [4]));

        var free = await SaveFlowAsync("PR free flow", FlowTriggers.PrNewComment, Reviewer, "review");
        var second = CommentsOn(WaitPr, "9:f", [9]);

        await HandleAsync(second);

        var recorded = Assert.Single(await EventsAsync(second.Trigger, second.SubjectKey));

        Assert.Equal(FlowTriggerOutcomes.Waiting, recorded.Outcome);
        Assert.Equal([free], (await ExecutionsOfAsync(recorded.Id)).Select(execution => execution.FlowId));
        Assert.Contains($"{busy}: ", recorded.Detail);
        Assert.Equal(2, (await ReviewTasksOfPullRequestAsync(WaitPr)).Count);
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

    // A resumed event runs only the flows that have no execution: the flows that started stay as they are.
    [Fact]
    public async Task A_resumed_event_runs_only_the_flows_that_have_no_execution_yet()
    {
        var first = await SaveFlowAsync("Resume flow A", FlowTriggers.NewBug, Planner, "planning");
        var second = await SaveFlowAsync("Resume flow B", FlowTriggers.NewBug, Planner, "planning");
        var raised = Bug(ResumedBugId, "resume-key");

        await HandleAsync(raised);

        var recorded = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "resume-key"));
        var before = await ExecutionsOfAsync(recorded.Id);

        // The second flow waits for the first execution on the PBI; once that ends, the resumed event starts only the second.
        await CancelAsync(Assert.Single(before).Id);
        await HandleAsync(raised);

        var after = await ExecutionsOfAsync(recorded.Id);

        Assert.Equal([first], before.Select(execution => execution.FlowId));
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
        await CancelAsync(Assert.Single(await ExecutionsOfAsync(recorded.Id)).Id);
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

        var keys = await SweepKeysAsync();

        Assert.Contains("sweep-old", keys);
        Assert.DoesNotContain("sweep-new", keys);
    }

    [Fact]
    public async Task The_sweep_skips_an_event_whose_payload_cannot_be_read_and_still_lists_the_others()
    {
        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await db.Database.ExecuteSqlAsync($"insert into flow_trigger_event (vault, \"trigger\", subject_key, payload, outcome, raised_at) values ({PowerLoomHost.Vault}, {FlowTriggers.NewBug}, 'sweep-array', '[]'::jsonb, 'pending', now() - interval '10 minutes'), ({PowerLoomHost.Vault}, {FlowTriggers.NewBug}, 'sweep-null', 'null'::jsonb, 'pending', now() - interval '10 minutes'), ({PowerLoomHost.Vault}, {FlowTriggers.NewBug}, 'sweep-readable', '{{\"title\":\"x\",\"description\":\"\",\"pbiId\":71211}}'::jsonb, 'pending', now() - interval '10 minutes')");
        }

        var keys = await SweepKeysAsync();

        Assert.Contains("sweep-readable", keys);
        Assert.DoesNotContain("sweep-array", keys);
        Assert.DoesNotContain("sweep-null", keys);
    }

    // Events that wait for days on a busy PBI have their own cap, so a lost event is still recovered; only a waiting event whose holder
    // has ended is run again.
    [Fact]
    public async Task Waiting_events_do_not_crowd_out_a_lost_event_and_only_those_whose_holder_ended_are_run_again()
    {
        var flow = await SaveFlowAsync("Crowd holder", FlowTriggers.NewPbi, Planner, "planning");

        await InsertHolderAsync("FX-TR-CROWD", flow, CrowdPbiId, FlowStatuses.Running);
        await InsertHolderAsync("FX-TR-ENDED", flow, CrowdPbiId + 1000, FlowStatuses.Cancelled);

        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
            var payload = $"{{\"title\":\"x\",\"description\":\"\",\"pbiId\":{CrowdPbiId}}}";

            await db.Database.ExecuteSqlAsync($"insert into flow_trigger_event (vault, \"trigger\", subject_key, payload, outcome, raised_at, waiting_for, waiting_since) select {PowerLoomHost.Vault}, {FlowTriggers.NewBug}, {CrowdPrefix} || 'wait-' || n, {payload}::jsonb, 'waiting', now() - interval '1 hour', 'FX-TR-CROWD', now() - interval '1 hour' from generate_series(1, 60) as n");
            await db.Database.ExecuteSqlAsync($"insert into flow_trigger_event (vault, \"trigger\", subject_key, payload, outcome, raised_at, waiting_for, waiting_since) values ({PowerLoomHost.Vault}, {FlowTriggers.NewBug}, {CrowdPrefix + "freed"}, {payload}::jsonb, 'waiting', now(), 'FX-TR-ENDED', now())");
            await db.Database.ExecuteSqlAsync($"insert into flow_trigger_event (vault, \"trigger\", subject_key, payload, outcome, raised_at) values ({PowerLoomHost.Vault}, {FlowTriggers.NewBug}, {CrowdPrefix + "lost"}, {payload}::jsonb, 'pending', now() - interval '10 minutes')");
        }

        var keys = await SweepKeysAsync();

        Assert.Contains(CrowdPrefix + "lost", keys);
        Assert.Contains(CrowdPrefix + "freed", keys);
        Assert.DoesNotContain(keys, key => key.StartsWith(CrowdPrefix + "wait-"));
    }

    // Only the guard's busy refusal waits: a flow that can't start for another reason is dropped even while the PBI is busy.
    [Fact]
    public async Task A_refusal_that_is_not_a_busy_PBI_is_dropped_even_while_the_PBI_is_busy()
    {
        var holder = await SaveFlowAsync("Busy PBI holder", FlowTriggers.NewPbi, Planner, "planning");
        var broken = await SaveFlowAsync("No first agent", FlowTriggers.NewBug, Planner, "planning");

        await InsertHolderAsync("FX-TR-BUSY", holder, ThrownBugId, FlowStatuses.Running);
        await SetDefinitionAsync(broken, "{\"nodes\": [], \"edges\": []}");
        await HandleAsync(Bug(ThrownBugId, "busy-other-key"));

        var recorded = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "busy-other-key"));

        Assert.Equal((FlowTriggerOutcomes.Failed, (string?)null), (recorded.Outcome, recorded.WaitingFor));
        Assert.Contains("no first agent", recorded.Detail);
    }

    [Fact]
    public async Task An_event_that_waits_longer_than_the_limit_ends_as_failed_naming_the_holder()
    {
        var holder = await SaveFlowAsync("Long holder", FlowTriggers.NewPbi, Planner, "planning");

        await SaveFlowAsync("Long wait", FlowTriggers.NewBug, Planner, "planning");
        await InsertHolderAsync("FX-TR-LONG", holder, ResumedBugId, FlowStatuses.Running);

        var raised = Bug(ResumedBugId, "long-key");

        await HandleAsync(raised);

        var waiting = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "long-key"));

        Assert.Equal((FlowTriggerOutcomes.Waiting, "FX-TR-LONG"), (waiting.Outcome, waiting.WaitingFor));

        using (var scope = host.Host.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowTriggerEvents.Where(row => row.Id == waiting.Id).ExecuteUpdateAsync(set => set.SetProperty(row => row.WaitingSince, DateTime.UtcNow.AddDays(-8)));
        }

        Assert.Contains("long-key", await SweepKeysAsync());

        await HandleAsync(raised);

        var failed = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "long-key"));

        Assert.Equal((FlowTriggerOutcomes.Failed, (string?)null), (failed.Outcome, failed.WaitingFor));
        Assert.StartsWith("Gave up after waiting 7 days for FX-TR-LONG.", failed.Detail);
        Assert.Empty(await ExecutionsOfAsync(waiting.Id));
    }

    // A busy refusal whose holder had already ended when the guard read it again records no holder; the next sweep runs it again.
    [Fact]
    public async Task A_waiting_event_without_a_holder_is_run_again_on_the_next_sweep()
    {
        var holder = await SaveFlowAsync("No holder holder", FlowTriggers.NewPbi, Planner, "planning");

        await SaveFlowAsync("No holder wait", FlowTriggers.NewBug, Planner, "planning");
        await InsertHolderAsync("FX-TR-GONE", holder, ResumedBugId, FlowStatuses.Running);

        var raised = Bug(ResumedBugId, "no-holder-key");

        await HandleAsync(raised);

        var recorded = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "no-holder-key"));

        using (var scope = host.Host.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowTriggerEvents.Where(row => row.Id == recorded.Id).ExecuteUpdateAsync(set => set.SetProperty(row => row.WaitingFor, (string?)null));
        }

        Assert.Contains("no-holder-key", await SweepKeysAsync());

        await HandleAsync(raised);

        Assert.Equal((FlowTriggerOutcomes.Waiting, "FX-TR-GONE"), (recorded.Outcome, Assert.Single(await EventsAsync(FlowTriggers.NewBug, "no-holder-key")).WaitingFor));

        await CancelAsync("FX-TR-GONE");
        await HandleAsync(raised);

        Assert.Equal(FlowTriggerOutcomes.Started, Assert.Single(await EventsAsync(FlowTriggers.NewBug, "no-holder-key")).Outcome);
        Assert.Single(await ExecutionsOfAsync(recorded.Id));
    }

    [Fact]
    public async Task Giving_up_on_one_flow_while_another_of_the_event_started_ends_the_event_partial()
    {
        var first = await SaveFlowAsync("Partial A", FlowTriggers.NewBug, Planner, "planning");

        await SaveFlowAsync("Partial B", FlowTriggers.NewBug, Planner, "planning");

        var raised = Bug(ParentId, "partial-give-up-key");

        await HandleAsync(raised);

        var waiting = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "partial-give-up-key"));
        var started = Assert.Single(await ExecutionsOfAsync(waiting.Id));

        using (var scope = host.Host.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowTriggerEvents.Where(row => row.Id == waiting.Id).ExecuteUpdateAsync(set => set.SetProperty(row => row.WaitingSince, DateTime.UtcNow.AddDays(-8)));
        }

        await HandleAsync(raised);

        var ended = Assert.Single(await EventsAsync(FlowTriggers.NewBug, "partial-give-up-key"));

        Assert.Equal((first, FlowTriggerOutcomes.Partial), (started.FlowId, ended.Outcome));
        Assert.StartsWith($"Gave up after waiting 7 days for {started.Id}.", ended.Detail);
        Assert.Equal([started.Id], (await ExecutionsOfAsync(waiting.Id)).Select(execution => execution.Id));
    }

    [Fact]
    public void A_maximum_wait_below_one_day_is_refused_at_startup()
    {
        var validators = host.Host.Services.GetServices<IValidateOptions<FlowTriggerOptions>>().ToList();
        var results = validators.Select(validator => validator.Validate(Options.DefaultName, new FlowTriggerOptions { MaxWaitDays = 0 })).ToList();

        Assert.Contains(results, result => result.Failed && result.FailureMessage.Contains("FlowTriggers:MaxWaitDays must be at least 1"));
    }

    // An execution of `flowId` that holds `pbiId`, written as the start would.
    private async Task InsertHolderAsync(string id, string flowId, int pbiId, string status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync($"insert into flow_execution (id, flow_id, flow_version, definition, vault, target_kind, target_pbi_id, status) values ({id}, {flowId}, 1, '{{\"nodes\": [], \"edges\": []}}'::jsonb, {PowerLoomHost.Vault}, 'task', {pbiId}, {status})");
    }

    private async Task<List<string>> SweepKeysAsync()
    {
        var sweep = host.Host.Services.GetServices<ICronSource>().OfType<PendingTriggerCronSource>().Single();
        var entries = await sweep.EntriesAsync(CancellationToken.None);

        return entries.Select(entry => ((SyncTriggerRaised)entry.Message).SubjectKey).ToList();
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
    // flow starts once, and the second keeps waiting for the first's execution on the PBI.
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

        Assert.Equal([first], executions.Select(execution => execution.FlowId));
        Assert.Equal(FlowTriggerOutcomes.Waiting, recorded.Outcome);
        Assert.Contains(second, recorded.Detail);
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

    private static SyncTriggerRaised CommentsOn(int prId, string key, List<int> threads) => new(PowerLoomHost.Vault, FlowTriggers.PrNewComment, $"{prId}:{key}", new SyncTriggerPayload($"New comments on PR {prId}", "", PrId: prId, Threads: threads));

    private async Task<List<LocalItem>> ReviewTasksOfPullRequestAsync(int prId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await ReviewTasks.Of(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), prId).AsNoTracking().OrderBy(item => item.Id).ToListAsync();
    }

    private Task CancelAsync(string executionId)
    {
        return host.Host.PostJson(new { vault = PowerLoomHost.Vault }, $"/api/flow-executions/{executionId}/cancel").Receive<FlowExecutionView>();
    }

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

        foreach (var prId in new[] { FirstPr, FirstPr + 1, WaitPr, OtherWaitPr })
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
