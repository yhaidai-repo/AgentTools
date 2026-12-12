using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Features.Tasks.DeleteItem.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

// KI-058 (FX-303 copy): the answer to the last question of a waiting flow leaves no hold that names it, so the execution row reads
// "queued" and not "blocked" until the dispatcher checks the task again.
[Collection(PowerLoomCollection.Name)]
public sealed class ClosedItemHoldsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const int AdoId = 63957;
    private const string Question = "Q-63957-012";
    private const string Called = "RT-63957-001";
    private const string Refinement = "RT-63957-003";
    private const string OverBudget = "RT-63957-004";
    private const string BlockedTask = "RT-63957-005";
    private const string CalledHold = $"Waiting for the agents it called: waiting for {Question}, {Refinement}";
    private const string BudgetHold = "Budget exceeded: $5.95 of $5.00";

    public Task InitializeAsync() => Task.CompletedTask;

    public Task DisposeAsync() => DeleteItemsAsync();

    [Fact]
    public async Task Answering_the_question_takes_it_off_the_wait_holds_and_leaves_the_others()
    {
        await SeedAsync();

        await host.Host.Scenario(scenario => scenario.Post.Json(new CloseRequest(AdoId, CloseDecision.Answer, "Confirm", false)).ToUrl($"/api/items/{Question}/close"));

        await AssertHoldsAfterCloseAsync();
    }

    [Fact]
    public async Task Deleting_the_question_does_the_same()
    {
        await SeedAsync();

        await host.Host.Scenario(scenario => scenario.Delete.Json(new DeleteItemRequest(AdoId)).ToUrl($"/api/items/{Question}"));

        await AssertHoldsAfterCloseAsync();
    }

    [Fact]
    public async Task A_close_made_in_a_persons_place_does_the_same()
    {
        await SeedAsync();

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var question = await db.LocalItems.SingleAsync(item => item.Id == Question);

        await ItemClosing.CloseAsync(db, question, new CloseItemRequest(Question, AdoId, CloseDecision.Answer, "Confirm", false), CancellationToken.None, "coordinator:FX-63957", "coordinator");

        await AssertHoldsAfterCloseAsync();
    }

    [Fact]
    public async Task A_task_that_ends_done_is_taken_off_the_holds_that_wait_for_it()
    {
        await SeedAsync();

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var refinement = await db.LocalItems.SingleAsync(item => item.Id == Refinement);

        await TaskEnding.FinishAsync(db, refinement, TaskEnding.Actor, null, CancellationToken.None);

        Assert.Equal([$"Waiting for the agents it called: waiting for {Question}"], await HoldsOfAsync(Called));
        Assert.Equal([BudgetHold], await HoldsOfAsync(OverBudget));
    }

    private async Task AssertHoldsAfterCloseAsync()
    {
        Assert.Equal([$"Waiting for the agents it called: waiting for {Refinement}"], await HoldsOfAsync(Called));
        Assert.Empty(await HoldsOfAsync(Refinement));
        Assert.Equal([BudgetHold], await HoldsOfAsync(OverBudget));
        Assert.Equal([$"Waiting for you: {Question}"], await HoldsOfAsync(BlockedTask));
        Assert.Equal(ItemStatus.Open, (await ItemAsync(Refinement)).Status);
    }

    private async Task<List<string>> HoldsOfAsync(string id) => ItemData.StringsOfList((await ItemAsync(id)).HeldBy);

    private async Task<LocalItem> ItemAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task DeleteItemsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.PbiId == AdoId).ExecuteDeleteAsync();
    }

    private async Task SeedAsync()
    {
        await DeleteItemsAsync();

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (!await db.WorkItems.AnyAsync(row => row.AdoId == AdoId))
        {
            db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Closed item holds PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.InProgress, SyncedAt = DateTime.UtcNow });
        }

        db.LocalItems.Add(new LocalItem { Id = Question, Kind = ItemKinds.Question, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Which repos?", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]" });
        db.LocalItems.Add(TaskOf(Called, ItemStatus.Open, CalledHold));
        db.LocalItems.Add(TaskOf(Refinement, ItemStatus.Open, $"Waiting for you: {Question}"));
        db.LocalItems.Add(TaskOf(OverBudget, ItemStatus.Open, BudgetHold));
        db.LocalItems.Add(TaskOf(BlockedTask, ItemStatus.Blocked, $"Waiting for you: {Question}"));
        await db.SaveChangesAsync();
    }

    private static LocalItem TaskOf(string id, ItemStatus status, string hold) =>
        new() { Id = id, Kind = ItemKinds.Implement, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Task", Status = status, Assignee = "agent:implement", HeldBy = JsonSerializer.Serialize(new[] { hold }) };
}
