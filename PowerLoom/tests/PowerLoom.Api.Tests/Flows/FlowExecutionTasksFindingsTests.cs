using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Flows;

// A finding carries the execution of the task that reported it, but is not one of the execution's tasks: it neither holds the
// execution open nor is cancelled with it.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowExecutionTasksFindingsTests(PowerLoomHost host)
{
    private const string Execution = "FX-FINDINGS-1";

    [Fact]
    public async Task The_tasks_of_an_execution_are_its_items_but_not_its_findings()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreItemsAsync(db);

        var tasks = await FlowExecutionTasks.LoadAllAsync(db, Execution, CancellationToken.None);

        Assert.Equal(["XT-FINDINGS-QUESTION", "XT-FINDINGS-TASK"], tasks.Select(task => task.Id).Order(StringComparer.Ordinal).ToList());
        await transaction.RollbackAsync();
    }

    private static async Task StoreItemsAsync(PowerLoomDbContext db)
    {
        db.LocalItems.Add(Item("XT-FINDINGS-TASK", ItemKinds.Planning, "agent:planner", null));
        await db.SaveChangesAsync();

        db.LocalItems.AddRange(
            Item("XT-FINDINGS-QUESTION", ItemKinds.Question, "human", "XT-FINDINGS-TASK"),
            Item("F-FINDINGS-1", ItemKinds.Finding, "human", "XT-FINDINGS-TASK"));
        await db.SaveChangesAsync();
    }

    private static LocalItem Item(string id, string kind, string assignee, string? parentId)
    {
        return new LocalItem { Id = id, Kind = kind, ParentId = parentId, FlowExecutionId = Execution, Vault = PowerLoomHost.Vault, Title = id, Status = ItemStatus.Open, Assignee = assignee, HeldBy = "[]" };
    }
}
