using System.Net;
using Alba;
using PowerLoom.Features.Tasks.SettleTask.Models;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Tasks;

// A committed run settles its task through POST /api/tasks/{id}/settle (single write API, stage 2): it waits (data.dependsOn, the
// hold and the run's line), is released, or keeps what a budget stop waits for; a repeat writes nothing twice.
[Collection(PowerLoomCollection.Name)]
public sealed class SettleTaskTests(PowerLoomHost host)
{
    [Fact]
    public async Task A_task_that_waits_goes_back_to_open_with_its_dependencies_hold_and_run_line_and_a_repeat_changes_nothing()
    {
        var seed = new StatusEndpointSeed(host, 64111);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress, data: """{"keep":"yes","dependsOn":["Q-1"]}""");
        await seed.AddOpenQuestionAsync();

        var runId = await seed.AddRunAsync("001");
        var request = new { kind = "wait", runId, ids = new[] { "Q-2", "Q-1" }, reason = "It lacks facts to go on" };
        var settled = await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", request);
        var repeated = await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", request);
        var task = await seed.LoadTaskAsync("001");
        var history = (await seed.HistoryAsync(seed.Id("001"))).Single();

        Assert.True(settled.Applied);
        Assert.False(repeated.Applied);
        Assert.Equal(ItemStatus.Open, task.Status);
        Assert.Contains("\"dependsOn\": [\"Q-1\", \"Q-2\"]", task.Data);
        Assert.Contains("\"keep\": \"yes\"", task.Data);
        Assert.Equal("""["It lacks facts to go on: waiting for Q-2, Q-1"]""", task.HeldBy);
        Assert.Contains("It lacks facts to go on: waiting for Q-2, Q-1", await seed.RunOutputsAsync(runId));
        Assert.Equal(("agent-runner", null), (history.Actor, history.RunId));
        Assert.Equal(PipelineStatus.InProgress, await seed.PbiStatusAsync());
        Assert.Empty(await seed.PbiHistoryActorsAsync());
    }

    // P43: a wait for an item that waits for the task would make each wait for the other.
    [Fact]
    public async Task A_wait_for_an_item_that_already_waits_for_the_task_writes_no_wait_and_blocks_the_task_with_the_deadlock_reason()
    {
        var seed = new StatusEndpointSeed(host, 64120);

        try
        {
            await seed.SeedPbiAsync();
            await seed.AddTaskAsync("001", ItemStatus.InProgress);
            await seed.AddTaskAsync("002", ItemStatus.Open, data: $$"""{"dependsOn":["{{seed.Id("001")}}"]}""");

            var runId = await seed.AddRunAsync("001");
            var settled = await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "wait", runId, ids = new[] { seed.Id("002") } });
            var task = await seed.LoadTaskAsync("001");

            Assert.True(settled.Applied);
            Assert.Equal(ItemStatus.Blocked, task.Status);
            Assert.DoesNotContain(seed.Id("002"), task.Data ?? "");
            Assert.Equal($$"""["Deadlock: {{seed.Id("001")}} waits for {{seed.Id("002")}}, and {{seed.Id("002")}} waits for {{seed.Id("001")}}"]""", task.HeldBy);
            Assert.Contains($"Not waiting for {seed.Id("002")}: {seed.Id("002")} already waits for {seed.Id("001")}, so they would wait on each other", await seed.RunOutputsAsync(runId));
        }
        finally
        {
            await seed.RemoveAsync();
        }
    }

    [Fact]
    public async Task A_wait_for_two_items_writes_only_the_one_that_does_not_wait_for_the_task()
    {
        var seed = new StatusEndpointSeed(host, 64121);

        try
        {
            await seed.SeedPbiAsync();
            await seed.AddTaskAsync("001", ItemStatus.InProgress);
            await seed.AddTaskAsync("002", ItemStatus.Open, data: $$"""{"dependsOn":["{{seed.Id("001")}}"]}""");
            await seed.AddTaskAsync("003", ItemStatus.Open);

            var runId = await seed.AddRunAsync("001");

            await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "wait", runId, ids = new[] { seed.Id("002"), seed.Id("003") } });

            var task = await seed.LoadTaskAsync("001");

            Assert.Equal(ItemStatus.Open, task.Status);
            Assert.Contains($"\"dependsOn\": [\"{seed.Id("003")}\"]", task.Data);
            Assert.Equal($$"""["Waiting for {{seed.Id("003")}}"]""", task.HeldBy);
        }
        finally
        {
            await seed.RemoveAsync();
        }
    }

    // P45, FX-289: the Coordinator waits for its worker, so the worker's own questions are not waited for a second time.
    [Fact]
    public async Task A_wait_for_a_worker_leaves_out_the_questions_the_worker_waits_for_or_asked_and_keeps_the_others()
    {
        var seed = new StatusEndpointSeed(host, 64123);

        try
        {
            await seed.SeedPbiAsync();
            await seed.AddTaskAsync("001", ItemStatus.InProgress);
            await seed.AddTaskAsync("007", ItemStatus.Open, data: $$"""{"dependsOn":["{{seed.QuestionId("027")}}"]}""");
            await seed.AddTaskAsync("008", ItemStatus.Open);
            await seed.AddQuestionAsync("027");
            await seed.AddQuestionAsync("026", "007");
            await seed.AddQuestionAsync("030");

            var runId = await seed.AddRunAsync("001");
            var ids = new[] { seed.Id("007"), seed.Id("008"), seed.QuestionId("027"), seed.QuestionId("026"), seed.QuestionId("030") };

            await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "wait", runId, ids });

            var task = await seed.LoadTaskAsync("001");
            var outputs = await seed.RunOutputsAsync(runId);

            Assert.Contains($"\"dependsOn\": [\"{seed.Id("007")}\", \"{seed.Id("008")}\", \"{seed.QuestionId("030")}\"]", task.Data);
            Assert.Equal($$"""["Waiting for {{seed.Id("007")}}, {{seed.Id("008")}}, {{seed.QuestionId("030")}}"]""", task.HeldBy);
            Assert.Contains($"Not waited for directly: {seed.QuestionId("027")} ({seed.Id("007")} waits for it)", outputs);
            Assert.Contains($"Not waited for directly: {seed.QuestionId("026")} ({seed.Id("007")} asked it)", outputs);
        }
        finally
        {
            await seed.RemoveAsync();
        }
    }

    [Fact]
    public async Task A_budget_stop_leaves_out_an_item_that_already_waits_for_the_task()
    {
        var seed = new StatusEndpointSeed(host, 64122);

        try
        {
            await seed.SeedPbiAsync();
            await seed.AddTaskAsync("001", ItemStatus.InProgress);
            await seed.AddTaskAsync("002", ItemStatus.Open, data: $$"""{"dependsOn":["{{seed.Id("001")}}"]}""");

            var runId = await seed.AddRunAsync("001");

            await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "budget", runId, ids = new[] { seed.Id("002") } });

            var task = await seed.LoadTaskAsync("001");

            Assert.Equal(ItemStatus.InProgress, task.Status);
            Assert.DoesNotContain(seed.Id("002"), task.Data ?? "");
        }
        finally
        {
            await seed.RemoveAsync();
        }
    }

    [Fact]
    public async Task A_late_settlement_of_an_earlier_run_leaves_the_task_handed_out_again()
    {
        var seed = new StatusEndpointSeed(host, 64116);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress);

        var first = await seed.AddRunAsync("001");

        await seed.AddRunAsync("001");

        var settled = await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "wait", runId = first, ids = new[] { "Q-9" } });

        Assert.False(settled.Applied);
        Assert.Equal((ItemStatus.InProgress, "[]"), ((await seed.LoadTaskAsync("001")).Status, (await seed.LoadTaskAsync("001")).HeldBy));
    }

    [Theory]
    [InlineData("wait", 64117)]
    [InlineData("release", 64118)]
    [InlineData("budget", 64119)]
    public async Task A_settlement_that_names_no_run_is_refused_and_leaves_the_task_alone(string kind, int adoId)
    {
        var seed = new StatusEndpointSeed(host, adoId);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress);
        await seed.AddRunAsync("001");

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { kind, ids = new[] { "Q-1" } }).ToUrl($"/api/tasks/{seed.Id("001")}/settle");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Equal((ItemStatus.InProgress, "[]"), ((await seed.LoadTaskAsync("001")).Status, (await seed.LoadTaskAsync("001")).HeldBy));
    }

    [Fact]
    public async Task A_wait_without_a_reason_says_waiting_for_the_items()
    {
        var seed = new StatusEndpointSeed(host, 64112);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress);

        var runId = await seed.AddRunAsync("001");

        await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "wait", runId, ids = new[] { "Q-9" } });

        Assert.Equal("""["Waiting for Q-9"]""", (await seed.LoadTaskAsync("001")).HeldBy);
    }

    [Fact]
    public async Task A_release_opens_the_task_without_a_hold_and_tells_the_run()
    {
        var seed = new StatusEndpointSeed(host, 64113);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress, heldBy: """["old"]""");

        var runId = await seed.AddRunAsync("001");

        await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "release", runId, ids = new[] { "Q-3" } });

        var task = await seed.LoadTaskAsync("001");

        Assert.Equal((ItemStatus.Open, "[]"), (task.Status, task.HeldBy));
        Assert.Contains("Nothing to wait for: Q-3 closed already; the task runs again", await seed.RunOutputsAsync(runId));
    }

    [Fact]
    public async Task A_budget_stop_keeps_its_dependencies_without_changing_the_status()
    {
        var seed = new StatusEndpointSeed(host, 64114);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress, data: """{"dependsOn":["Q-1"]}""");

        var runId = await seed.AddRunAsync("001");

        await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "budget", runId, ids = new[] { "Q-1", "Q-4" } });

        var task = await seed.LoadTaskAsync("001");

        Assert.Equal(ItemStatus.InProgress, task.Status);
        Assert.Contains("\"dependsOn\": [\"Q-1\", \"Q-4\"]", task.Data);
        Assert.Empty(await seed.HistoryAsync(seed.Id("001")));
    }

    [Fact]
    public async Task A_task_that_is_not_in_progress_is_left_alone_and_a_settlement_with_no_items_or_task_is_refused()
    {
        var seed = new StatusEndpointSeed(host, 64115);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.Blocked, heldBy: """["by a person"]""");

        var runId = await seed.AddRunAsync("001");
        var settled = await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "wait", runId, ids = new[] { "Q-1" } });

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { kind = "wait", runId, ids = Array.Empty<string>() }).ToUrl($"/api/tasks/{seed.Id("001")}/settle");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { kind = "wait", runId, ids = new[] { "Q-1" } }).ToUrl("/api/tasks/AT-64115-404/settle");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });

        Assert.False(settled.Applied);
        Assert.Equal("""["by a person"]""", (await seed.LoadTaskAsync("001")).HeldBy);
    }
}
