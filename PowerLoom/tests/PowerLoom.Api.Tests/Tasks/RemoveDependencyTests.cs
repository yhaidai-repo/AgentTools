using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.AspNetCore.Mvc;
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
public sealed class RemoveDependencyTests(PowerLoomHost host) : IAsyncLifetime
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
    private const string PersonTask = "HT-63901-009";
    private const string HeldForPerson = "XT-63901-010";
    private const string Anchored = "XT-63901-011";
    private const string BehindAgent = "XT-63901-012";
    private const string OtherAgentTask = "AT-63901-013";
    private const string CoordinatorHeld = "XT-63901-014";
    private const string Failed = "XT-63901-015";
    private const string Deadlocked = "XT-63901-016";
    private const string DeadlockPartner = "XT-63901-017";
    private const string Agent = "fr148-agent";
    private const string FailureReason = $"Failed 3 times; the last error: {PersonTask} was not found";
    private const string CoordinatorSentence = ". The Coordinator was started 3 times for each and no run finished with it.";

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
    }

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

    // FR-148: the dispatcher computes the "Waiting for you" hold from every open item for the person on the PBI, so leaving
    // data.dependsOn alone freed nothing.
    [Fact]
    public async Task Removing_a_person_task_ends_its_hold_for_good()
    {
        await SeedHoldsAsync();

        var first = await RemoveAsync(HeldForPerson, PersonTask);
        var second = await RemoveAsync(HeldForPerson, TeamQuestion);
        var task = await ItemAsync(HeldForPerson);

        Assert.Equal([$"Waiting for you: {TeamQuestion}"], first.HeldBy);
        Assert.Empty(second.HeldBy);
        Assert.Empty(second.DependsOn);
        Assert.Equal((ItemStatus.Open, "[]"), (task.Status, task.HeldBy));
        Assert.Empty(await ReasonsOfAsync(HeldForPerson, TaskValidation.HumanItems));
        Assert.Equal(ItemStatus.Open, (await ItemAsync(PersonTask)).Status);
    }

    [Fact]
    public async Task A_removed_item_still_holds_the_other_tasks_of_the_PBI()
    {
        await SeedHoldsAsync();

        await RemoveAsync(HeldForPerson, PersonTask);

        Assert.Contains($"Waiting for you: {PersonTask}, {TeamQuestion}", await ReasonsOfAsync(Anchored, TaskValidation.HumanItems));
    }

    [Fact]
    public async Task Removing_an_access_task_ends_the_wait_for_access()
    {
        await SeedHoldsAsync();

        var removed = await RemoveAsync(Anchored, PersonTask);

        Assert.Empty(removed.HeldBy);
        Assert.Empty(ItemData.StringsOf((await ItemAsync(Anchored)).Data, "rerunAfter"));
        Assert.Empty(await ReasonsOfAsync(Anchored));
    }

    [Fact]
    public async Task Removing_another_agents_task_ends_the_wait_for_it()
    {
        await SeedHoldsAsync();

        var removed = await RemoveAsync(BehindAgent, OtherAgentTask);
        var reasons = await ReasonsOfAsync(BehindAgent, TaskValidation.OtherAgentTasks);

        Assert.Empty(removed.HeldBy);
        Assert.DoesNotContain(reasons, reason => reason.EndsWith(OtherAgentTask));
    }

    [Fact]
    public async Task A_refusal_names_the_real_reason()
    {
        await SeedAsync();

        var gate = await RefusalAsync(Gated, GateReview);
        var flow = await RefusalAsync(Step, Predecessor);
        var unrelated = await RefusalAsync(Waiting, "Q-63901-999");

        Assert.Contains("hand-off gate", gate);
        Assert.Contains("flow's order", flow);
        Assert.Contains($"It is held by: Waiting for {TeamQuestion}", unrelated);
    }

    [Fact]
    public async Task A_multi_item_hold_loses_only_the_item()
    {
        await SeedHoldsAsync();

        var removed = await RemoveAsync(CoordinatorHeld, PersonTask);

        Assert.Equal("blocked", removed.Status);
        Assert.Equal([$"Waiting for you: {TeamQuestion}{CoordinatorSentence}"], removed.HeldBy);
    }

    [Fact]
    public async Task A_failure_hold_that_names_the_item_stays_and_the_task_stays_blocked()
    {
        await SeedHoldsAsync();

        var removed = await RemoveAsync(Failed, PersonTask);
        var task = await ItemAsync(Failed);

        Assert.Equal([FailureReason], removed.HeldBy);
        Assert.Equal(ItemStatus.Blocked, task.Status);
        Assert.Empty(removed.DependsOn);
    }

    // P43: a task blocked because the item it wanted to wait for already waits for it was never given the wait, so only the hold names it.
    [Fact]
    public async Task A_task_blocked_by_a_deadlock_hold_opens_again_when_the_other_item_is_removed()
    {
        await SeedAsync();
        await SeedDeadlockAsync();

        try
        {
            var removed = await RemoveAsync(Deadlocked, DeadlockPartner);

            Assert.Equal("open", removed.Status);
            Assert.Empty(removed.HeldBy);
            Assert.Equal(ItemStatus.Open, (await ItemAsync(Deadlocked)).Status);
        }
        finally
        {
            await DeleteAsync(Deadlocked, DeadlockPartner);
        }
    }

    [Fact]
    public async Task The_answer_shows_what_still_holds_the_task()
    {
        await SeedHoldsAsync();

        var removed = await RemoveAsync(Anchored, PersonTask);
        var mixed = await RemoveAsync(Mixed, Predecessor);

        Assert.Empty(removed.HeldBy);
        Assert.Equal([$"Waiting for {TeamQuestion}"], mixed.HeldBy);
        Assert.Equal(HeldBy($"Waiting for {TeamQuestion}"), (await ItemAsync(Mixed)).HeldBy);
    }

    [Fact]
    public async Task A_rerun_forgets_the_removed_items()
    {
        await SeedHoldsAsync();
        await RemoveAsync(HeldForPerson, PersonTask);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = await db.LocalItems.SingleAsync(item => item.Id == HeldForPerson);

        await TaskRerun.ReopenAsync(db, task, startOver: false, CancellationToken.None);

        Assert.Empty(ItemData.StringsOf((await ItemAsync(HeldForPerson)).Data, ItemData.WaivedItemsKey));
    }

    private async Task SeedDeadlockAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = Deadlocked, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.Blocked, Assignee = "agent:implement", HeldBy = HeldBy(DependencyCycles.DeadlockReason(Deadlocked, DeadlockPartner, [])) });
        db.LocalItems.Add(new LocalItem { Id = DeadlockPartner, Kind = ItemKinds.Planning, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Plan", Status = ItemStatus.Open, Assignee = "agent:planning", Data = $$$"""{"dependsOn":["{{{Deadlocked}}}"]}""", HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private async Task DeleteAsync(params string[] ids)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => ids.Contains(item.Id)).ExecuteDeleteAsync();
    }

    private async Task<string> RefusalAsync(string taskId, string dependencyId)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Json(new RemoveDependencyRequest(AdoId)).ToUrl($"/api/tasks/{taskId}/dependencies/{dependencyId}");
            scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
        });

        return (await result.ReadAsJsonAsync<ProblemDetails>())!.Detail!;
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

    private async Task<List<string>> ReasonsOfAsync(string taskId, params string[] waitFor)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId);

        return await TaskValidation.ValidateAsync(db, task, "implement", waitFor, true, CancellationToken.None);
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

        var blockedReason = $"It lacks facts to go on: waiting for {Review}";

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

    // On top of the PBI's items, with the plan review done: an open person task, tasks it holds through a dependency and an access
    // anchor, and a task behind another agent's open task.
    private async Task SeedHoldsAsync()
    {
        await SeedAsync();

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.LocalItems.Where(item => item.Id == GateReview).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Done));

        db.LocalItems.Add(new LocalItem { Id = PersonTask, Kind = ItemKinds.Human, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Check by hand", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = HeldForPerson, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.Open, Assignee = $"agent:{Agent}", Data = $$$"""{"dependsOn":["{{{PersonTask}}}"]}""", HeldBy = HeldBy($"Waiting for you: {PersonTask}, {TeamQuestion}") });
        db.LocalItems.Add(new LocalItem { Id = Anchored, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.Open, Assignee = "agent:implement", Data = $$$"""{"rerunAfter":["{{{PersonTask}}}"]}""", HeldBy = HeldBy($"Waiting for access: {PersonTask}") });
        db.LocalItems.Add(new LocalItem { Id = OtherAgentTask, Kind = ItemKinds.Planning, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Plan", Status = ItemStatus.Open, Assignee = "agent:planning", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = BehindAgent, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.Open, Assignee = "agent:implement", HeldBy = HeldBy($"Waiting for planning: {OtherAgentTask}") });
        db.LocalItems.Add(new LocalItem { Id = CoordinatorHeld, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.Blocked, Assignee = "agent:implement", HeldBy = HeldBy($"Waiting for you: {PersonTask}, {TeamQuestion}{CoordinatorSentence}") });
        db.LocalItems.Add(new LocalItem { Id = Failed, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Implement", Status = ItemStatus.Blocked, Assignee = "agent:implement", Data = $$$"""{"dependsOn":["{{{PersonTask}}}"]}""", HeldBy = HeldBy(FailureReason) });
        await db.SaveChangesAsync();

        var definition = $$"""{"id":"{{Agent}}","label":"{{Agent}}","enabled":true,"waitFor":["humanItems"],"handles":["implement"]}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private static string HeldBy(string reason) => JsonSerializer.Serialize(new[] { reason });
}
