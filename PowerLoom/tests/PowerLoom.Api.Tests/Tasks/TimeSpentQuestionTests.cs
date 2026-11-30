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

// The hours are asked once, when a flow execution with a PBI ends (FlowCompletionTests), never for a task that ends Done on its own,
// whoever made it or started its run (user instruction 2026-11-30: every finished test task asked it).
[Collection(PowerLoomCollection.Name)]
public sealed class TimeSpentQuestionTests(PowerLoomHost host)
{
    private const int AdoId = 64151;

    [Theory]
    [InlineData("TS-USER-DISPATCH", """{"createdBy":"user"}""", "dispatch")]
    [InlineData("TS-USER-RUN-NOW", """{"createdBy":"user"}""", TaskClaims.PersonStartActor)]
    [InlineData("TS-SCHEDULE-RUN-NOW", """{"createdBy":"schedule","scheduleId":7}""", TaskClaims.PersonStartActor)]
    [InlineData("TS-AGENT-DISPATCH", """{"createdBy":"agent"}""", "dispatch")]
    public async Task A_finished_standalone_task_asks_nothing_whoever_made_it_or_started_its_run(string id, string data, string starter)
    {
        await SeedTaskAsync(id, data: data);
        await StartAsync(id, starter);

        await EndAsync(id);

        Assert.Empty(await QuestionsAsync(id));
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

    private async Task<List<LocalItem>> QuestionsAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.FromSql($"select * from local_item where data->'timeSpent'->>'taskId' = {taskId}").AsNoTracking().ToListAsync();
    }
}
