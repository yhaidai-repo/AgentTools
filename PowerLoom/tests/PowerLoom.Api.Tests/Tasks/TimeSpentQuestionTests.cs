using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Tasks;

// A task the runner ends Done outside any flow, PBI and parent asks the person's hours once, when a person created it or started
// that run (user decision 2026-11-27); a flow's task is asked about when its execution ends (FlowCompletionTests).
[Collection(PowerLoomCollection.Name)]
public sealed class TimeSpentQuestionTests(PowerLoomHost host)
{
    private const int AdoId = 64151;

    [Fact]
    public async Task A_finished_standalone_task_asks_the_hours_once_even_when_it_runs_again()
    {
        await SeedTaskAsync("TS-ALONE-001");

        await EndAsync("TS-ALONE-001");
        await SetInProgressAsync("TS-ALONE-001");
        await EndAsync("TS-ALONE-001");

        var question = Assert.Single(await QuestionsAsync("TS-ALONE-001"));

        Assert.Equal(((int?)null, PowerLoomHost.Vault, ItemStatus.Open, "How many hours did you spend on Standalone TS-ALONE-001?"), (question.PbiId, question.Vault, question.Status, question.Title));
    }

    [Fact]
    public async Task A_finished_task_with_a_PBI_or_a_parent_asks_nothing()
    {
        await new StatusEndpointSeed(host, AdoId).SeedPbiAsync();
        await SeedTaskAsync("TS-PBI-001", pbiId: AdoId);
        await SeedTaskAsync("TS-PARENT-001");
        await SeedTaskAsync("TS-CHILD-001", parentId: "TS-PARENT-001");

        await EndAsync("TS-PBI-001");
        await EndAsync("TS-CHILD-001");

        Assert.Empty(await QuestionsAsync("TS-PBI-001"));
        Assert.Empty(await QuestionsAsync("TS-CHILD-001"));
    }

    [Fact]
    public async Task A_scheduled_or_agent_made_task_the_dispatcher_started_asks_nothing()
    {
        await SeedTaskAsync("TS-SCHEDULED-001", data: """{"createdBy":"schedule","scheduleId":7}""");
        await SeedTaskAsync("TS-OLD-SCHEDULED-001", data: """{"createdBy":"user","scheduleId":7}""");
        await SeedTaskAsync("TS-AGENT-001", data: """{"createdBy":"agent"}""");

        foreach (var id in new[] { "TS-SCHEDULED-001", "TS-OLD-SCHEDULED-001", "TS-AGENT-001" })
        {
            await StartAsync(id, "dispatch");
            await EndAsync(id);

            Assert.Empty(await QuestionsAsync(id));
        }
    }

    [Fact]
    public async Task A_scheduled_task_whose_finishing_run_a_person_started_asks_the_hours()
    {
        await SeedTaskAsync("TS-RUN-NOW-001", data: """{"createdBy":"schedule","scheduleId":7}""");
        await StartAsync("TS-RUN-NOW-001", TaskClaims.PersonStartActor);

        await EndAsync("TS-RUN-NOW-001");

        Assert.Single(await QuestionsAsync("TS-RUN-NOW-001"));
    }

    [Fact]
    public async Task A_run_the_dispatcher_started_after_a_persons_one_asks_nothing()
    {
        await SeedTaskAsync("TS-RETRIED-001", data: """{"createdBy":"agent"}""");
        await StartAsync("TS-RETRIED-001", TaskClaims.PersonStartActor);
        await StartAsync("TS-RETRIED-001", "dispatch");

        await EndAsync("TS-RETRIED-001");

        Assert.Empty(await QuestionsAsync("TS-RETRIED-001"));
    }

    [Fact]
    public async Task Closing_a_PBI_cancels_its_open_items_and_leaves_its_time_question_open()
    {
        const int closedAdoId = 64152;

        await new StatusEndpointSeed(host, closedAdoId).SeedPbiAsync();
        await SeedTaskAsync("TS-WAITING-001", pbiId: closedAdoId, status: ItemStatus.Open);
        await SeedTaskAsync("TS-HOURS-001", pbiId: closedAdoId, status: ItemStatus.Open, data: """{"timeSpent":{"executionId":null,"pbiId":64152,"taskId":null}}""");

        await host.Host.Services.TrackActivity().Timeout(TimeSpan.FromSeconds(30)).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario => scenario.Post.Json(new { adoIds = new[] { closedAdoId } }).ToUrl("/api/pbis/close")));

        Assert.Equal((ItemStatus.Cancelled, ItemStatus.Open), (await StatusOfAsync("TS-WAITING-001"), await StatusOfAsync("TS-HOURS-001")));
    }

    [Fact]
    public async Task A_task_that_does_not_end_done_asks_nothing()
    {
        await SeedTaskAsync("TS-BLOCKED-001");

        await host.Host.PostJson(new { outcome = "blocked", reason = "No access" }, "/api/tasks/TS-BLOCKED-001/end").Receive<TaskEnded>();

        Assert.Empty(await QuestionsAsync("TS-BLOCKED-001"));
    }

    private async Task SeedTaskAsync(string id, int? pbiId = null, string? parentId = null, ItemStatus status = ItemStatus.InProgress, string data = """{"createdBy":"user"}""")
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Research, PbiId = pbiId, ParentId = parentId, Vault = PowerLoomHost.Vault, Title = $"Standalone {id}", Status = status, Assignee = "agent:research", Data = data, HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    // The dispatcher's claim of the task, whose actor says who started the run.
    private async Task StartAsync(string id, string actor)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.LocalItems.Where(item => item.Id == id).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Open));

        Assert.True(await TaskClaims.ClaimAsync(db, id, actor, CancellationToken.None));
    }

    private async Task<ItemStatus> StatusOfAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return (await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id)).Status;
    }

    private async Task EndAsync(string id)
    {
        var ended = await host.Host.PostJson(new { outcome = "done" }, $"/api/tasks/{id}/end").Receive<TaskEnded>();

        Assert.True(ended!.Applied);
    }

    private async Task SetInProgressAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == id).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.InProgress));
    }

    private async Task<List<LocalItem>> QuestionsAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.FromSql($"select * from local_item where data->'timeSpent'->>'taskId' = {taskId}").AsNoTracking().ToListAsync();
    }
}
