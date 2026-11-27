using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Pbis;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.AgentRun;
using PowerLoom.Features.Agents.Completed.Models;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Agents.Dispatch.Models;
using PowerLoom.Infrastructure.Runner.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Agents;

[Collection(PowerLoomCollection.Name)]
public sealed class AgentRunTests(PowerLoomHost host)
{
    private const string Agent = "research";
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    [Fact]
    public async Task Run_now_holds_a_waiting_task_starts_a_valid_one_and_the_callback_ends_it_without_a_hand_on()
    {
        const int waiting = 62001;
        const int ready = 62002;
        var runner = host.Host.Services.GetRequiredService<FakeRunnerClient>();

        await SeedPbiAsync(waiting, withOpenQuestion: true);
        await SeedPbiAsync(ready, withOpenQuestion: false);
        runner.BusyAnswers = 1;

        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl($"/api/agents/{Agent}/run");
            scenario.StatusCodeShouldBe(202);
        }));
        var held = await LoadTaskAsync($"AT-{waiting}-001");
        var started = await LoadTaskAsync($"AT-{ready}-001");

        Assert.Single(session.Executed.MessagesOf<DispatchAgent>());
        Assert.Equal((ItemStatus.Open, $"[\"Waiting for you: Q-{waiting}-001\"]"), (held.Status, held.HeldBy));
        Assert.Equal((ItemStatus.InProgress, "[]"), (started.Status, started.HeldBy));
        Assert.Equal(PipelineStatus.InProgress, (await LoadPbiAsync(ready)).PipelineStatus);
        Assert.Equal(TaskClaims.PersonStartActor, await StartActorAsync(started.Id));

        // Busy once, then accepted: the retry is a delayed message, polled from the database.
        await WaitUntilAsync(() => runner.Requests.Count(request => request.TaskId == started.Id) == 2);

        await EndTaskAsync(started.Id, ItemStatus.Done);

        var completed = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CompletedRunRequest(null, RunOutcome.Success, null)).ToUrl($"/api/agent-runs/{started.Id}/completed");
            scenario.StatusCodeShouldBe(202);
        }));
        var ended = await LoadTaskAsync(started.Id);

        Assert.Single(completed.Executed.MessagesOf<AgentRunCompleted>());
        Assert.Single(completed.Executed.MessagesOf<PbiChanged>());
        // No hand-on: agents create the next tasks themselves with create_task (user decision 2026-10-13).
        Assert.Equal(ItemStatus.Done, ended.Status);
        Assert.Empty(await OpenTaskIdsAsync(ready, AgentStages.AnyAgent));
    }

    // The dispatch reads the runner's free slots: with every slot busy it claims nothing, so no claimed task queues up on
    // busy retries; the task is still open for the next dispatch.
    [Fact]
    public async Task Dispatch_claims_nothing_while_every_slot_of_the_runner_is_busy()
    {
        const int adoId = 62006;
        var taskId = $"AT-{adoId}-001";
        var runner = host.Host.Services.GetRequiredService<FakeRunnerClient>();

        await SeedPbiAsync(adoId, withOpenQuestion: false);
        runner.Health = new RunnerHealth(true, ["AT-OTHER-001"], 1, null);

        try
        {
            await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
            {
                scenario.Post.Json(new { }).ToUrl($"/api/agents/{Agent}/run");
                scenario.StatusCodeShouldBe(202);
            }));
        }
        finally
        {
            runner.Health = FakeRunnerClient.Unreachable;
        }

        var task = await LoadTaskAsync(taskId);

        Assert.Equal((ItemStatus.Open, "[]"), (task.Status, task.HeldBy));
        Assert.DoesNotContain(runner.Requests, request => request.TaskId == taskId);
    }

    [Fact]
    public async Task A_run_without_a_callback_times_out_and_the_task_is_open_again()
    {
        const int adoId = 62003;
        var taskId = $"DT-{adoId}-001";

        await SeedPbiAsync(adoId, withOpenQuestion: false, withResearchTask: false);
        await SeedDesignTaskAsync(adoId, taskId);

        // The design agent's timeoutMinutes is 0: the test host's 2 s margin alone.
        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl("/api/agents/design/run");
            scenario.StatusCodeShouldBe(202);
        }));

        var runId = await SeedRunningRunAsync(adoId, taskId);

        await WaitUntilAsync(async () => (await LoadTaskAsync(taskId)).Status == ItemStatus.Open);

        var task = await LoadTaskAsync(taskId);
        var run = await LoadRunAsync(runId);

        Assert.StartsWith("[\"Timed out: ", task.HeldBy);
        Assert.Equal(RunOutcome.Timeout, run.Outcome);
        Assert.NotNull(run.EndedAt);
    }

    [Fact]
    public async Task Run_now_says_why_nothing_starts_for_a_disabled_agent_and_an_agent_without_open_tasks()
    {
        using (var scope = host.Host.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlRawAsync("""INSERT INTO agent_config.agent (id, definition) VALUES ('switched-off', '{{"id":"switched-off","label":"Switched off","enabled":false}}') ON CONFLICT (id) DO NOTHING""");
        }

        var disabled = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl("/api/agents/switched-off/run");
            scenario.StatusCodeShouldBe(409);
        });
        var idle = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl("/api/agents/vault-review/run");
            scenario.StatusCodeShouldBe(202);
        });
        var answer = idle.ReadAsJson<DispatchedAgent>()!;

        Assert.Contains("Switched off is disabled: switch on Enabled", await disabled.ReadAsTextAsync());
        Assert.Equal(0, answer.OpenTasks);
        Assert.StartsWith("Nothing to run: Vault review has no open task", answer.Message);
    }

    [Fact]
    public async Task An_unknown_agent_is_refused_and_the_schedule_lists_the_enabled_ones()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl("/api/agents/nobody/run");
            scenario.StatusCodeShouldBe(404);
        });

        var entries = await CronEntriesAsync();

        Assert.Contains(entries, entry => entry.Key == $"agent:{Agent}" && entry.Cron == "*/15 * * * *" && entry.Message is DispatchAgent dispatch && dispatch.AgentId == Agent);
        Assert.DoesNotContain(entries, entry => entry.Key == "agent:vault-review");
    }

    [Fact]
    public async Task A_re_run_of_a_task_whose_review_was_cancelled_is_blocked_again_by_the_gate_instead_of_starting()
    {
        const int adoId = 62005;
        var taskId = $"AT-{adoId}-001";
        var runner = host.Host.Services.GetRequiredService<FakeRunnerClient>();

        await SeedPbiAsync(adoId, withOpenQuestion: false);
        await SeedCancelledReviewAsync(adoId, taskId);
        await RerunAsync(adoId, taskId);

        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl($"/api/agents/{Agent}/run");
            scenario.StatusCodeShouldBe(202);
        }));
        var task = await LoadTaskAsync(taskId);

        Assert.Equal((ItemStatus.Blocked, $"[\"HT-{adoId}-001 was cancelled: the review never approved it\"]"), (task.Status, task.HeldBy));
        Assert.DoesNotContain(runner.Requests, request => request.TaskId == taskId);
    }

    // The research task depends on a review human task, cancelled, that a gate approve hand-off created; the task was
    // blocked by the gate and is now about to be Re-run.
    private async Task SeedCancelledReviewAsync(int adoId, string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var (planning, review) = ($"PT-{adoId}-001", $"HT-{adoId}-001");

        db.LocalItems.Add(new LocalItem { Id = planning, Kind = "planning", PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Plan", Status = ItemStatus.Done, Assignee = "agent:planning", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = review, Kind = ItemKinds.Human, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Review the plan", Status = ItemStatus.Cancelled, Assignee = "human", HeldBy = "[]" });
        await db.SaveChangesAsync();
        await db.Database.ExecuteSqlAsync($"insert into handoff (from_task_id, from_agent, to_kind, to_item_id, intent, gate, body, status) values ({planning}, 'planning', 'human', {review}, 'review', 'approve', 'Review the plan.', 'closed')");
        await db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set
            .SetProperty(item => item.Status, ItemStatus.Blocked)
            .SetProperty(item => item.Data, $$$"""{"dependsOn":["{{{review}}}"]}""")
            .SetProperty(item => item.HeldBy, $"[\"{review} was cancelled: the review never approved it\"]"));
    }

    private async Task RerunAsync(int adoId, string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var rerun = await PowerLoom.Domain.Tasks.TaskRerun.RerunAsync(db, adoId, taskId, startOver: false, CancellationToken.None);

        Assert.True(rerun.Ok);
    }

    private async Task SeedPbiAsync(int adoId, bool withOpenQuestion, bool withResearchTask = true)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = $"PBI {adoId}", AdoState = "Committed", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.InProgress, SyncedAt = DateTime.UtcNow });

        if (withResearchTask)
            db.LocalItems.Add(new LocalItem { Id = $"AT-{adoId}-001", Kind = ItemKinds.Research, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Research the PBI", Status = ItemStatus.Open, Assignee = $"agent:{Agent}", HeldBy = "[]" });

        if (withOpenQuestion)
            db.LocalItems.Add(new LocalItem { Id = $"Q-{adoId}-001", Kind = ItemKinds.Question, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Which tenant?", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]" });

        await db.SaveChangesAsync();
    }

    private async Task SeedDesignTaskAsync(int adoId, string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = taskId, Kind = ItemKinds.Design, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Design the implementation", Status = ItemStatus.Open, Assignee = "agent:design", HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private async Task<long> SeedRunningRunAsync(int adoId, string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var run = new AgentRun { PbiId = adoId, ItemId = taskId, Stage = "design", Outcome = RunOutcome.Running };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();

        return run.Id;
    }

    // What the runner does at the end of a run: the task's status is its to set.
    private async Task EndTaskAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task<string> StartActorAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityId == taskId && row.ToStatus == "in-progress").OrderByDescending(row => row.Id).Select(row => row.Actor).FirstAsync();
    }

    private async Task<LocalItem> LoadTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<WorkItem> LoadPbiAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().SingleAsync(row => row.AdoId == adoId);
    }

    private async Task<AgentRun> LoadRunAsync(long id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AgentRuns.AsNoTracking().SingleAsync(run => run.Id == id);
    }

    private async Task<List<string>> OpenTaskIdsAsync(int adoId, string assignee)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().Where(item => item.PbiId == adoId && item.Assignee == assignee && item.Status == ItemStatus.Open).Select(item => item.Id).ToListAsync();
    }

    private async Task<List<CronEntry>> CronEntriesAsync()
    {
        var entries = new List<CronEntry>();

        foreach (var source in host.Host.Services.GetServices<ICronSource>())
            entries.AddRange(await source.EntriesAsync(CancellationToken.None));

        return entries;
    }

    private static Task WaitUntilAsync(Func<bool> condition) => WaitUntilAsync(() => Task.FromResult(condition()));

    private static async Task WaitUntilAsync(Func<Task<bool>> condition)
    {
        var deadline = DateTime.UtcNow + Timeout;

        while (!await condition() && DateTime.UtcNow < deadline)
            await Task.Delay(200);

        Assert.True(await condition(), "the condition was not met in time");
    }
}
