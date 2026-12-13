using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

// A task an agent created waits for the items it depends on (chaining v2, user decision 2026-10-13); any close releases it.
[Collection(PowerLoomCollection.Name)]
public sealed class TaskDependenciesTests(PowerLoomHost host)
{
    private const int AdoId = 63003;
    private const string Question = "Q-63003-001";
    private const string Cancelled = "AT-63003-001";
    private const string Design = "DT-63003-001";
    private const string DoneReview = "HT-63004-901";
    private const string AnsweredQuestion = "Q-63004-902";
    private const string AfterDone = "DT-63004-903";
    private const string FactProposal = "Q-63007-001";
    private const string PlainQuestion = "Q-63007-002";
    private const string AfterFact = "DT-63007-001";
    private const string AfterBoth = "DT-63007-002";
    private const string First = "DT-63006-001";
    private const string Second = "DT-63006-002";
    private const string Third = "DT-63006-003";

    [Fact]
    public async Task A_task_waits_for_its_open_dependencies_and_starts_once_they_close()
    {
        await SeedAsync();

        var held = await ReasonsOfAsync(Design);

        await SetStatusAsync(Question, ItemStatus.Answered);

        var released = await ReasonsOfAsync(Design);

        Assert.Equal([$"Waiting for {Question}"], held);
        Assert.Empty(released);
    }

    // Demo run 2026-11-15: a task left held by an item that was done already. A closed dependency never counts, so a task
    // whose dependencies are all closed has nothing to wait for.
    [Fact]
    public async Task A_task_whose_dependencies_are_all_done_has_nothing_to_wait_for()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = DoneReview, Kind = ItemKinds.Human, Vault = PowerLoomHost.Vault, Title = "Done review", Status = ItemStatus.Done, Assignee = "human", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = AnsweredQuestion, Kind = ItemKinds.Question, Vault = PowerLoomHost.Vault, Title = "Answered", Status = ItemStatus.Answered, Assignee = "human", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = AfterDone, Kind = ItemKinds.Design, Vault = PowerLoomHost.Vault, Title = "Design", Status = ItemStatus.Open, Assignee = "agent:design", Data = $$$"""{"dependsOn":["{{{DoneReview}}}","{{{AnsweredQuestion}}}"]}""", HeldBy = "[]" });
        await db.SaveChangesAsync();

        Assert.Empty(await ReasonsOfAsync(AfterDone));
    }

    // A fact proposal is vault upkeep (user decision 2026-12-08, P39): it holds no task, though it is open and named in dependsOn.
    [Fact]
    public async Task A_fact_proposal_in_dependsOn_holds_nothing()
    {
        try
        {
            await SeedFactProposalCaseAsync();

            Assert.Empty(await ReasonsOfAsync(AfterFact));
            Assert.Equal([$"Waiting for {PlainQuestion}"], await ReasonsOfAsync(AfterBoth));
        }
        finally
        {
            await DeleteAsync(FactProposal, PlainQuestion, AfterFact, AfterBoth);
        }
    }

    // P43: tasks that wait for each other never start; the hold names both.
    [Fact]
    public async Task A_task_in_a_circle_of_two_is_held_with_a_deadlock_reason_naming_both()
    {
        try
        {
            await SeedCircleAsync(First, Second);

            Assert.Equal([$"Waiting for {Second}", $"Deadlock: {First} waits for {Second}, and {Second} waits for {First}"], await ReasonsOfAsync(First));
            Assert.Equal([$"Waiting for {First}", $"Deadlock: {Second} waits for {First}, and {First} waits for {Second}"], await ReasonsOfAsync(Second));
        }
        finally
        {
            await DeleteAsync(First, Second, Third);
        }
    }

    [Fact]
    public async Task A_task_in_a_circle_of_three_names_the_chain()
    {
        try
        {
            await SeedCircleAsync(First, Second, Third);

            Assert.Equal([$"Waiting for {Second}", $"Deadlock: {First} waits for {Second}, and {Second} waits for {First} through {Third}"], await ReasonsOfAsync(First));
        }
        finally
        {
            await DeleteAsync(First, Second, Third);
        }
    }

    [Fact]
    public async Task A_task_waiting_on_a_chain_that_does_not_come_back_has_no_deadlock_reason()
    {
        try
        {
            await SeedChainAsync(First, Second, Third);

            Assert.Equal([$"Waiting for {Second}"], await ReasonsOfAsync(First));
        }
        finally
        {
            await DeleteAsync(First, Second, Third);
        }
    }

    // Each task waits for the next, and the last for the first.
    private async Task SeedCircleAsync(params string[] ids)
    {
        await SeedWaitsAsync(ids.Select((id, index) => (id, (string?)ids[(index + 1) % ids.Length])));
    }

    // Each task waits for the next; the last waits for nothing.
    private async Task SeedChainAsync(params string[] ids)
    {
        await SeedWaitsAsync(ids.Select((id, index) => (id, index + 1 < ids.Length ? ids[index + 1] : null)));
    }

    private async Task SeedWaitsAsync(IEnumerable<(string Id, string? WaitsFor)> tasks)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        foreach (var (id, waitsFor) in tasks)
            db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Design, Vault = PowerLoomHost.Vault, Title = $"Task {id}", Status = ItemStatus.Open, Assignee = "agent:design", Data = waitsFor is null ? null : $$"""{"dependsOn":["{{waitsFor}}"]}""", HeldBy = "[]" });

        await db.SaveChangesAsync();
    }

    private async Task SeedFactProposalCaseAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = FactProposal, Kind = ItemKinds.Question, Vault = PowerLoomHost.Vault, Title = "Add this fact?", Status = ItemStatus.Open, Assignee = "human", Data = """{"fact":{"claim":"A claim"}}""", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = PlainQuestion, Kind = ItemKinds.Question, Vault = PowerLoomHost.Vault, Title = "Which branch?", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = AfterFact, Kind = ItemKinds.Design, Vault = PowerLoomHost.Vault, Title = "After the fact", Status = ItemStatus.Open, Assignee = "agent:design", Data = $$$"""{"dependsOn":["{{{FactProposal}}}"]}""", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = AfterBoth, Kind = ItemKinds.Design, Vault = PowerLoomHost.Vault, Title = "After both", Status = ItemStatus.Open, Assignee = "agent:design", Data = $$$"""{"dependsOn":["{{{FactProposal}}}","{{{PlainQuestion}}}"]}""", HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private async Task DeleteAsync(params string[] ids)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.LocalItems.Where(item => ids.Contains(item.Id)).ExecuteDeleteAsync();
    }

    private async Task<List<string>> ReasonsOfAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId);

        return await TaskValidation.ValidateAsync(db, task, "design", [], true, CancellationToken.None);
    }

    private async Task SetStatusAsync(string id, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var item = await db.LocalItems.SingleAsync(row => row.Id == id);

        item.Status = status;
        await db.SaveChangesAsync();
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Dependencies PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.InProgress, SyncedAt = DateTime.UtcNow });
        db.LocalItems.Add(new LocalItem { Id = Question, Kind = ItemKinds.Question, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Which field is the End Date?", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = Cancelled, Kind = ItemKinds.Research, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Research", Status = ItemStatus.Cancelled, Assignee = "agent:research", HeldBy = "[]" });
        db.LocalItems.Add(new LocalItem { Id = Design, Kind = ItemKinds.Design, PbiId = AdoId, Vault = PowerLoomHost.Vault, Title = "Design", Status = ItemStatus.Open, Assignee = "agent:design", Data = $$$"""{"dependsOn":["{{{Question}}}","{{{Cancelled}}}"]}""", HeldBy = "[]" });

        await db.SaveChangesAsync();
    }
}
