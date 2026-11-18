using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Tasks.RemoveDependency.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

// A person removes one item from what a task waits for (demo run 2026-11-15: a hand-off named a team's open question the task
// never needed, and nothing took it off again): the item leaves data.dependsOn, the holds naming it go, and a blocked task with
// no hold left is open again for the dispatcher.
[Collection(PowerLoomCollection.Name)]
public sealed class RemoveDependencyTests(PowerLoomHost host)
{
    private const int AdoId = 63901;
    private const string TeamQuestion = "Q-63901-001";
    private const string Review = "HT-63901-002";
    private const string Waiting = "XT-63901-001";
    private const string Blocked = "XT-63901-002";
    private const string Running = "XT-63901-003";
    private const string GateReview = "HT-63901-004";
    private const string Gated = "XT-63901-008";
    private const string Predecessor = "XT-63901-005";
    private const string Step = "XT-63901-006";
    private const string Mixed = "XT-63901-007";

    [Fact]
    public async Task Removing_an_unrelated_open_question_lets_the_task_start()
    {
        await SeedAsync();

        var held = await ReasonsOfAsync(Waiting);
        var removed = await RemoveAsync(Waiting, TeamQuestion);
        var task = await ItemAsync(Waiting);

        Assert.Equal([$"Waiting for {TeamQuestion}"], held);
        Assert.Equal((Waiting, "open"), (removed.Id, removed.Status));
        Assert.Equal([Review], removed.DependsOn);
        Assert.Equal((ItemStatus.Open, "[]"), (task.Status, task.HeldBy));
        Assert.Equal([Review], ItemData.StringsOf(task.Data, "dependsOn"));
        Assert.Equal(true, ItemData.BoolOf(task.Data, "blocking"));
        Assert.Empty(await ReasonsOfAsync(Waiting));
    }

    [Fact]
    public async Task A_task_blocked_only_by_the_item_is_open_again()
    {
        await SeedAsync();

        var removed = await RemoveAsync(Blocked, Review);
        var task = await ItemAsync(Blocked);

        Assert.Equal("open", removed.Status);
        Assert.Empty(removed.DependsOn);
        Assert.Equal((ItemStatus.Open, "[]"), (task.Status, task.HeldBy));
        Assert.Empty(await ReasonsOfAsync(Blocked));
    }

    [Fact]
    public async Task A_task_that_does_not_depend_on_the_item_a_running_one_and_an_unknown_one_are_refused()
    {
        await SeedAsync();

        await RefusedAsync(Waiting, "Q-63901-999", HttpStatusCode.Conflict);
        await RefusedAsync(Running, TeamQuestion, HttpStatusCode.Conflict);
        await RefusedAsync("XT-63901-999", TeamQuestion, HttpStatusCode.NotFound);

        Assert.Equal(ItemStatus.InProgress, (await ItemAsync(Running)).Status);
    }

    [Fact]
    public async Task A_hand_off_gate_and_a_flow_predecessor_stay()
    {
        await SeedAsync();

        await RefusedAsync(Gated, GateReview, HttpStatusCode.Conflict);
        await RefusedAsync(Step, Predecessor, HttpStatusCode.Conflict);

        Assert.Equal([GateReview], ItemData.StringsOf((await ItemAsync(Gated)).Data, "dependsOn"));
        Assert.Equal([Predecessor], ItemData.StringsOf((await ItemAsync(Step)).Data, "dependsOn"));
    }

    [Fact]
    public async Task A_hold_that_names_other_open_items_keeps_them()
    {
        await SeedAsync();

        var removed = await RemoveAsync(Mixed, TeamQuestion);
        var task = await ItemAsync(Mixed);

        Assert.Equal([Predecessor], removed.DependsOn);
        Assert.Equal(ItemStatus.Open, task.Status);
        Assert.Equal([$"Waiting for {Predecessor}"], JsonSerializer.Deserialize<List<string>>(task.HeldBy));
    }

    private async Task<RemovedDependency> RemoveAsync(string taskId, string dependencyId)
    {
        var result = await host.Host.Scenario(scenario => scenario.Delete.Json(new RemoveDependencyRequest(AdoId)).ToUrl($"/api/tasks/{taskId}/dependencies/{dependencyId}"));

        return (await result.ReadAsJsonAsync<RemovedDependency>())!;
    }

    private async Task RefusedAsync(string taskId, string dependencyId, HttpStatusCode status)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Json(new RemoveDependencyRequest(AdoId)).ToUrl($"/api/tasks/{taskId}/dependencies/{dependencyId}");
            scenario.StatusCodeShouldBe(status);
        });
    }

    private async Task<List<string>> ReasonsOfAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId);

        return await TaskValidation.ValidateAsync(db, task, "implement", [], true, CancellationToken.None);
    }

    private async Task<LocalItem> ItemAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    // The team's open question and a done review; a task waiting for both, one blocked with a reason naming the review, one running.
    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.LocalItems.Where(item => item.PbiId == AdoId).ExecuteDeleteAsync();

        if (!await db.WorkItems.AnyAsync(row => row.AdoId == AdoId))
            db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Dependency removal PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.InProgress, SyncedAt = DateTime.UtcNow });

        var blockedReason = $"The run ended blocked with nothing to wait for: waiting for {Review}. Settle what it names, then Re-run.";

        db.LocalItems.Add(new LocalItem { Id = TeamQuestion, Kind = ItemKinds.Question, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Which team owns the job?", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = Review, Kind = ItemKinds.Human, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Review", Status = ItemStatus.Done, Assignee = "human", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = Waiting, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.Open, Assignee = "agent:implement", Data = $$$"""{"dependsOn":["{{{TeamQuestion}}}","{{{Review}}}"],"blocking":true}""", HeldBy = HeldBy($"Waiting for {TeamQuestion}") });
        db.LocalItems.Add(new LocalItem { Id = Blocked, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.Blocked, Assignee = "agent:implement", Data = $$$"""{"dependsOn":["{{{Review}}}"]}""", HeldBy = HeldBy(blockedReason) });
        db.LocalItems.Add(new LocalItem { Id = Running, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.InProgress, Assignee = "agent:implement", Data = $$$"""{"dependsOn":["{{{TeamQuestion}}}"]}""", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = GateReview, Kind = ItemKinds.Human, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Plan review", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = Gated, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.Open, Assignee = "agent:implement", Data = $$$"""{"dependsOn":["{{{GateReview}}}"]}""", HeldBy = HeldBy($"Waiting for {GateReview}") });
        db.LocalItems.Add(new LocalItem { Id = Predecessor, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "First step", Status = ItemStatus.Open, Assignee = "agent:implement", FlowExecutionId = "FX-63901", Data = """{"flowNodeId":"a","key":"FX-63901:a"}""", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = Step, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Second step", Status = ItemStatus.Open, Assignee = "agent:implement", FlowExecutionId = "FX-63901", Data = $$$"""{"flowNodeId":"b","key":"FX-63901:b","dependsOn":["{{{Predecessor}}}"]}""", HeldBy = HeldBy($"Waiting for {Predecessor}") });
        db.LocalItems.Add(new LocalItem { Id = Mixed, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.Open, Assignee = "agent:implement", Data = $$$"""{"dependsOn":["{{{Predecessor}}}","{{{TeamQuestion}}}"]}""", HeldBy = HeldBy($"Waiting for {Predecessor}, {TeamQuestion}") });
        await db.SaveChangesAsync();
        await db.Database.ExecuteSqlAsync($"insert into handoff (from_task_id, from_agent, to_kind, to_item_id, intent, gate, body) values ({Waiting}, 'planning', 'human', {GateReview}, 'review', 'approve', 'Review the plan.')");
    }

    private static string HeldBy(string reason) => JsonSerializer.Serialize(new[] { reason });
}
