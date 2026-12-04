using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Features.Tasks.SettleTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

// A run that ends partial with nothing to wait for (user decision 2026-11-29): its first re-run is settled here, and the answer to
// the question a second one becomes ends the waiting task done or cancelled.
[Collection(PowerLoomCollection.Name)]
public sealed class PartialResultTests(PowerLoomHost host)
{
    private const string Rerun = "Re-run to finish it";
    private const string Accept = "Accept it as it is";
    private const string Cancel = "Cancel the task";
    private const string Reason = "The run ended partial with nothing to wait for: the GIF rendered. Settle what it names, then Re-run.";

    [Fact]
    public async Task The_one_rerun_opens_the_task_with_the_count_kept_and_no_attempt_counted()
    {
        var seed = new StatusEndpointSeed(host, 64181);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress, heldBy: """["old"]""", data: """{"keep":"yes"}""", attempts: 1);

        var runId = await seed.AddRunAsync("001");
        var request = new { kind = "rerun", runId, ids = Array.Empty<string>(), partialResults = 1 };
        var settled = await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", request);
        var repeated = await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", request);
        var task = await seed.LoadTaskAsync("001");

        Assert.True(settled.Applied);
        Assert.False(repeated.Applied);
        Assert.Equal((ItemStatus.Open, "[]", 1), (task.Status, task.HeldBy, task.Attempts));
        Assert.Equal((runId, 1), PartialResultsOf(task));
        Assert.Contains("\"keep\": \"yes\"", task.Data);
        Assert.Contains("the task runs once more to finish it", await seed.RunOutputsAsync(runId));
    }

    [Fact]
    public async Task A_rerun_with_a_count_of_zero_opens_the_task_and_counts_nothing()
    {
        var seed = new StatusEndpointSeed(host, 64199);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress, heldBy: """["old"]""", data: """{"keep":"yes"}""", attempts: 1);

        var runId = await seed.AddRunAsync("001");
        var settled = await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "rerun", runId, ids = Array.Empty<string>(), partialResults = 0 });
        var task = await seed.LoadTaskAsync("001");

        Assert.True(settled.Applied);
        Assert.Equal((ItemStatus.Open, "[]", 1), (task.Status, task.HeldBy, task.Attempts));
        Assert.DoesNotContain("partialResults", task.Data);
        Assert.Contains("the task runs again to do the rest", await seed.RunOutputsAsync(runId));
        await RefusedAsync(seed, new { kind = "partial", runId, ids = Array.Empty<string>(), partialResults = 0 });
    }

    [Fact]
    public async Task A_later_partial_result_only_keeps_its_count_and_one_without_a_run_or_count_is_refused()
    {
        var seed = new StatusEndpointSeed(host, 64182);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress);

        var runId = await seed.AddRunAsync("001");

        await seed.PostAsync<SettledTask>($"/api/tasks/{seed.Id("001")}/settle", new { kind = "partial", runId, ids = Array.Empty<string>(), partialResults = 2 });
        await RefusedAsync(seed, new { kind = "partial", runId, ids = Array.Empty<string>() });
        await RefusedAsync(seed, new { kind = "rerun", ids = Array.Empty<string>(), partialResults = 1 });

        var task = await seed.LoadTaskAsync("001");

        Assert.Equal(ItemStatus.InProgress, task.Status);
        Assert.Equal((runId, 2), PartialResultsOf(task));
        Assert.Empty(await seed.HistoryAsync(seed.Id("001")));
    }

    [Fact]
    public async Task Accept_ends_the_waiting_task_done_with_the_person_as_the_actor_and_releases_what_waited_for_it()
    {
        var seed = new StatusEndpointSeed(host, 64183);
        var question = await SeedWaitingTaskAsync(seed);

        await seed.AddTaskAsync("002", ItemStatus.Blocked, heldBy: """["Waiting for AT-64183-001"]""", data: """{"dependsOn":["AT-64183-001"]}""");
        await AnswerAsync(seed, question, Accept);

        var task = await seed.LoadTaskAsync("001");

        Assert.Equal((ItemStatus.Done, "[]"), (task.Status, task.HeldBy));
        Assert.Equal([("open", "done", "human")], (await seed.HistoryAsync(seed.Id("001"))).Select(row => (row.FromStatus!, row.ToStatus, row.Actor)));
        Assert.Equal(ItemStatus.Open, (await seed.LoadTaskAsync("002")).Status);
    }

    [Fact]
    public async Task Cancel_cancels_the_waiting_task()
    {
        var seed = new StatusEndpointSeed(host, 64184);
        var question = await SeedWaitingTaskAsync(seed);

        await AnswerAsync(seed, question, Cancel);

        var task = await seed.LoadTaskAsync("001");

        Assert.Equal((ItemStatus.Cancelled, "[]", $"Cancelled by the answer to {question}"), (task.Status, task.HeldBy, task.Resolution));
    }

    [Fact]
    public async Task Rerun_leaves_the_task_open_for_the_dispatcher()
    {
        var seed = new StatusEndpointSeed(host, 64185);
        var question = await SeedWaitingTaskAsync(seed);

        await AnswerAsync(seed, question, Rerun);

        Assert.Equal(ItemStatus.Open, (await seed.LoadTaskAsync("001")).Status);
        Assert.Empty(await seed.HistoryAsync(seed.Id("001")));
    }

    [Fact]
    public async Task A_dismissed_question_leaves_the_task_blocked_with_the_reason()
    {
        var seed = new StatusEndpointSeed(host, 64188);
        var question = await SeedWaitingTaskAsync(seed);

        await CloseAsync(seed, question, new { adoId = 64188, decision = CloseDecision.Dismiss, hasAttachment = false });

        var task = await seed.LoadTaskAsync("001");

        Assert.Equal((ItemStatus.Blocked, $"""["{Reason}"]"""), (task.Status, task.HeldBy));
        Assert.Equal([("open", "blocked", "human")], (await seed.HistoryAsync(seed.Id("001"))).Select(row => (row.FromStatus!, row.ToStatus, row.Actor)));
    }

    [Fact]
    public async Task A_comment_without_a_choice_is_refused_and_the_task_keeps_waiting()
    {
        var seed = new StatusEndpointSeed(host, 64189);
        var question = await SeedWaitingTaskAsync(seed);

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { adoId = 64189, decision = CloseDecision.Answer, resolution = "Not sure yet", hasAttachment = false }).ToUrl($"/api/items/{question}/close");
            scenario.StatusCodeShouldBe(System.Net.HttpStatusCode.BadRequest);
        });

        Assert.Equal(ItemStatus.Open, (await seed.LoadTaskAsync("001")).Status);
        Assert.Empty(await seed.HistoryAsync(seed.Id("001")));
    }

    [Fact]
    public async Task A_deleted_question_leaves_the_task_blocked_with_the_reason()
    {
        var seed = new StatusEndpointSeed(host, 64190);
        var question = await SeedWaitingTaskAsync(seed);

        await DeleteAsync(question, 64190);

        var task = await seed.LoadTaskAsync("001");

        Assert.Equal((ItemStatus.Blocked, $"""["{Reason}"]"""), (task.Status, task.HeldBy));
    }

    [Fact]
    public async Task Deleting_a_question_already_dismissed_leaves_the_task_run_again_since_as_it_is()
    {
        var seed = new StatusEndpointSeed(host, 64191);
        var question = await SeedWaitingTaskAsync(seed);

        await CloseAsync(seed, question, new { adoId = 64191, decision = CloseDecision.Dismiss, hasAttachment = false });
        await RerunAsync(seed.Id("001"), 64191, "human");
        await DeleteAsync(question, 64191);

        Assert.Equal(ItemStatus.Open, (await seed.LoadTaskAsync("001")).Status);
    }

    [Fact]
    public async Task Accept_leaves_a_task_that_no_longer_waits_for_the_question()
    {
        var seed = new StatusEndpointSeed(host, 64186);
        var question = await SeedWaitingTaskAsync(seed, dependsOn: "[]");

        await AnswerAsync(seed, question, Accept);

        Assert.Equal(ItemStatus.Open, (await seed.LoadTaskAsync("001")).Status);
    }

    [Fact]
    public async Task A_persons_rerun_starts_the_count_anew_and_the_coordinators_keeps_it()
    {
        var seed = new StatusEndpointSeed(host, 64187);
        const string counted = """{"partialResults":{"runId":1,"count":3}}""";

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.Blocked, data: counted);
        await seed.AddTaskAsync("002", ItemStatus.Blocked, data: counted);
        await RerunAsync(seed.Id("001"), 64187, "human");
        await RerunAsync(seed.Id("002"), 64187, "coordinator:1");

        Assert.DoesNotContain("partialResults", (await seed.LoadTaskAsync("001")).Data);
        Assert.Contains("partialResults", (await seed.LoadTaskAsync("002")).Data);
    }

    // The task as its settlement leaves it: open, held for the question about its partial result, which is asked under it.
    private async Task<string> SeedWaitingTaskAsync(StatusEndpointSeed seed, string? dependsOn = null)
    {
        await seed.SeedPbiAsync();

        var taskId = seed.Id("001");
        var questionId = taskId.Replace("AT-", "Q-");

        await seed.AddTaskAsync("001", ItemStatus.Open, heldBy: $"""["It ended partial again: waiting for {questionId}"]""", data: $$"""{"dependsOn":{{dependsOn ?? $"""["{questionId}"]"""}}}""");

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var data = $$$"""{"partialResult":{"runId":1,"blockReason":"{{{Reason}}}"},"form":{"fields":[{"id":"answer","label":"Your answer","kind":"buttons","options":["{{{Rerun}}}","{{{Accept}}}","{{{Cancel}}}"],"required":true,"default":null}]}}""";

        db.LocalItems.Add(new LocalItem { Id = questionId, Kind = ItemKinds.Question, PbiId = int.Parse(taskId.Split('-')[1]), ParentId = taskId, Vault = PowerLoomHost.Vault, Title = $"{taskId} ended partial", Status = ItemStatus.Open, Assignee = "human", Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();

        return questionId;
    }

    private Task AnswerAsync(StatusEndpointSeed seed, string questionId, string choice)
    {
        var adoId = int.Parse(questionId.Split('-')[1]);

        return CloseAsync(seed, questionId, new { adoId, decision = CloseDecision.Answer, hasAttachment = false, answers = new { answer = choice } });
    }

    private static Task CloseAsync(StatusEndpointSeed seed, string questionId, object request)
    {
        return seed.PostAsync<ClosedItem>($"/api/items/{questionId}/close", request);
    }

    private async Task DeleteAsync(string questionId, int adoId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var deleted = await ItemDeletion.DeleteAsync(db, adoId, questionId, CancellationToken.None);

        Assert.True(deleted.Ok);
    }

    private async Task RerunAsync(string taskId, int adoId, string actor)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var reopened = await TaskRerun.RerunAsync(db, adoId, taskId, startOver: false, CancellationToken.None, actor);

        Assert.True(reopened.Ok);
    }

    private async Task RefusedAsync(StatusEndpointSeed seed, object request)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/tasks/{seed.Id("001")}/settle");
            scenario.StatusCodeShouldBe(System.Net.HttpStatusCode.BadRequest);
        });
    }

    private static (long RunId, int Count) PartialResultsOf(LocalItem task)
    {
        using var data = System.Text.Json.JsonDocument.Parse(task.Data!);
        var kept = data.RootElement.GetProperty(ItemData.PartialResultsKey);

        return (kept.GetProperty("runId").GetInt64(), kept.GetProperty("count").GetInt32());
    }
}
