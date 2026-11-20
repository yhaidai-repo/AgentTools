using System.Net;
using Alba;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Tasks;

// The agent-runner ends the task of a run through POST /api/tasks/{id}/end (single write API, stage 2): the same status, hold,
// attempts and history (the runner as actor, with the run) as the TypeScript writer it replaces, and the PBI follows.
[Collection(PowerLoomCollection.Name)]
public sealed class EndTaskTests(PowerLoomHost host)
{
    private readonly StatusEndpointSeed seed = new(host, 64101);

    [Fact]
    public async Task A_finished_task_is_done_with_its_history_and_releases_the_task_waiting_only_for_it_and_a_repeat_writes_nothing()
    {
        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress);
        await seed.AddTaskAsync("002", ItemStatus.Blocked, heldBy: """["Waiting for AT-64101-001"]""", data: """{"dependsOn":["AT-64101-001"]}""");
        await seed.AddTaskAsync("003", ItemStatus.Blocked, heldBy: """["Failed 3 times; the last error: boom"]""", data: """{"dependsOn":["AT-64101-001"]}""");

        var runId = await seed.AddRunAsync("001");
        var ended = await seed.PostAsync<TaskEnded>($"/api/tasks/{seed.Id("001")}/end", new { outcome = "done", runId });
        var repeated = await seed.PostAsync<TaskEnded>($"/api/tasks/{seed.Id("001")}/end", new { outcome = "done", runId });
        var finished = await seed.LoadTaskAsync("001");
        var released = await seed.LoadTaskAsync("002");
        var kept = await seed.LoadTaskAsync("003");

        Assert.Equal((true, ItemStatus.Done), (ended.Applied, ended.Status));
        Assert.Equal([seed.Id("002")], ended.ReleasedDependents);
        Assert.False(repeated.Applied);
        Assert.NotNull(finished.ClosedAt);
        Assert.Equal([("in-progress", "done", "agent-runner", runId)], (await seed.HistoryAsync(seed.Id("001"))).Select(row => (row.FromStatus!, row.ToStatus, row.Actor, row.RunId!.Value)));
        Assert.Equal((ItemStatus.Open, "[]"), (released.Status, released.HeldBy));
        Assert.Equal([("blocked", "open", "agent-runner", runId)], (await seed.HistoryAsync(seed.Id("002"))).Select(row => (row.FromStatus!, row.ToStatus, row.Actor, row.RunId!.Value)));
        Assert.Equal(ItemStatus.Blocked, kept.Status);
    }

    [Fact]
    public async Task A_finished_task_keeps_a_dependent_waiting_while_another_dependency_is_open_or_it_waits_for_something_else()
    {
        var other = new StatusEndpointSeed(host, 64106);

        await other.SeedPbiAsync();
        await other.AddTaskAsync("001", ItemStatus.InProgress);
        await other.AddTaskAsync("002", ItemStatus.Open);
        await other.AddTaskAsync("003", ItemStatus.Blocked, heldBy: """["Waiting for AT-64106-001, AT-64106-002"]""", data: """{"dependsOn":["AT-64106-001","AT-64106-002"]}""");
        await other.AddTaskAsync("004", ItemStatus.Blocked, heldBy: """["Waiting for AT-64106-009"]""", data: """{"dependsOn":["AT-64106-001"]}""");

        var ended = await other.PostAsync<TaskEnded>($"/api/tasks/{other.Id("001")}/end", new { outcome = "done" });

        Assert.Empty(ended.ReleasedDependents);
        Assert.Equal(ItemStatus.Blocked, (await other.LoadTaskAsync("003")).Status);
        Assert.Equal(ItemStatus.Blocked, (await other.LoadTaskAsync("004")).Status);
    }

    [Fact]
    public async Task A_task_stopped_by_a_limit_goes_back_to_open_with_the_reason_and_no_attempt_and_the_pbi_history_is_left_to_the_run_end()
    {
        var limited = new StatusEndpointSeed(host, 64102);

        await limited.SeedPbiAsync();
        await limited.AddTaskAsync("001", ItemStatus.InProgress);
        await limited.AddOpenQuestionAsync();

        var ended = await limited.PostAsync<TaskEnded>($"/api/tasks/{limited.Id("001")}/end", new { outcome = "released", reason = "ChatGPT subscription limit reached, resets at 2099-01-01 00:00 UTC" });
        var task = await limited.LoadTaskAsync("001");
        var history = (await limited.HistoryAsync(limited.Id("001"))).Single();

        Assert.Equal(ItemStatus.Open, ended.Status);
        Assert.Equal((0, """["ChatGPT subscription limit reached, resets at 2099-01-01 00:00 UTC"]"""), (task.Attempts, task.HeldBy));
        Assert.Equal(("agent-runner", null), (history.Actor, history.RunId));
        Assert.Equal(PipelineStatus.InProgress, await limited.PbiStatusAsync());
        Assert.Empty(await limited.PbiHistoryActorsAsync());
    }

    [Fact]
    public async Task A_blocked_end_holds_the_task_with_its_reason_and_the_run()
    {
        var blocked = new StatusEndpointSeed(host, 64103);

        await blocked.SeedPbiAsync();
        await blocked.AddTaskAsync("001", ItemStatus.InProgress);

        var runId = await blocked.AddRunAsync("001");

        await blocked.PostAsync<TaskEnded>($"/api/tasks/{blocked.Id("001")}/end", new { outcome = "blocked", runId, reason = "Stopped in PowerLoom." });

        var task = await blocked.LoadTaskAsync("001");

        Assert.Equal((ItemStatus.Blocked, """["Stopped in PowerLoom."]"""), (task.Status, task.HeldBy));
        Assert.Equal(runId, (await blocked.HistoryAsync(blocked.Id("001"))).Single().RunId);
    }

    [Fact]
    public async Task A_failed_run_counts_an_attempt_and_blocks_the_task_with_its_last_error_at_the_limit()
    {
        var failing = new StatusEndpointSeed(host, 64104);

        await failing.SeedPbiAsync();
        await failing.AddTaskAsync("001", ItemStatus.InProgress, attempts: 1);

        var first = await failing.PostAsync<TaskEnded>($"/api/tasks/{failing.Id("001")}/end", new { outcome = "failed", reason = "boom", maxFailures = 3 });
        var afterFirst = await failing.LoadTaskAsync("001");

        await failing.SetStatusAsync("001", ItemStatus.InProgress);

        var second = await failing.PostAsync<TaskEnded>($"/api/tasks/{failing.Id("001")}/end", new { outcome = "failed", reason = "boom", maxFailures = 3 });
        var afterSecond = await failing.LoadTaskAsync("001");

        Assert.Equal((ItemStatus.Open, 2), (first.Status, afterFirst.Attempts));
        Assert.Equal((ItemStatus.Blocked, 3, """["Failed 3 times; the last error: boom"]"""), (second.Status, afterSecond.Attempts, afterSecond.HeldBy));
    }

    [Fact]
    public async Task Two_ends_at_once_apply_once()
    {
        var racing = new StatusEndpointSeed(host, 64107);

        await racing.SeedPbiAsync();
        await racing.AddTaskAsync("001", ItemStatus.InProgress);

        var body = new { outcome = "failed", reason = "boom", maxFailures = 5 };
        var ended = await Task.WhenAll(racing.PostAsync<TaskEnded>($"/api/tasks/{racing.Id("001")}/end", body), racing.PostAsync<TaskEnded>($"/api/tasks/{racing.Id("001")}/end", body));
        var task = await racing.LoadTaskAsync("001");

        Assert.Equal(1, ended.Count(result => result.Applied));
        Assert.Equal((ItemStatus.Open, 1), (task.Status, task.Attempts));
        Assert.Single(await racing.HistoryAsync(racing.Id("001")));
    }

    [Fact]
    public async Task A_late_end_of_an_earlier_run_leaves_the_task_the_dispatcher_handed_out_again()
    {
        var late = new StatusEndpointSeed(host, 64108);

        await late.SeedPbiAsync();
        await late.AddTaskAsync("001", ItemStatus.InProgress);

        var first = await late.AddRunAsync("001");
        var second = await late.AddRunAsync("001");
        var ended = await late.PostAsync<TaskEnded>($"/api/tasks/{late.Id("001")}/end", new { outcome = "done", runId = first });
        var current = await late.PostAsync<TaskEnded>($"/api/tasks/{late.Id("001")}/end", new { outcome = "blocked", runId = second, reason = "stopped" });

        Assert.Equal((false, ItemStatus.InProgress), (ended.Applied, ended.Status));
        Assert.Equal((true, ItemStatus.Blocked), (current.Applied, current.Status));
        Assert.Equal([second], (await late.HistoryAsync(late.Id("001"))).Select(row => row.RunId!.Value));
    }

    [Fact]
    public async Task A_task_that_is_not_in_progress_is_left_alone_and_a_missing_reason_or_task_is_refused()
    {
        var other = new StatusEndpointSeed(host, 64105);

        await other.SeedPbiAsync();
        await other.AddTaskAsync("001", ItemStatus.Open);

        var ended = await other.PostAsync<TaskEnded>($"/api/tasks/{other.Id("001")}/end", new { outcome = "blocked", reason = "x" });

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { outcome = "blocked" }).ToUrl($"/api/tasks/{other.Id("001")}/end");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { outcome = "done" }).ToUrl("/api/tasks/AT-64105-404/end");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });

        Assert.Equal((false, ItemStatus.Open), (ended.Applied, ended.Status));
        Assert.Empty(await other.HistoryAsync(other.Id("001")));
    }
}
