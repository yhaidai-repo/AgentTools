using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

// What holds an agent task behind "Waiting for you": the PBI's open items for the person, except findings, fact proposals
// and questions marked `blocking: false` (user decisions 2026-10-02 and 2026-11-20).
[Collection(PowerLoomCollection.Name)]
public sealed class HumanItemHoldTests(PowerLoomHost host)
{
    [Fact]
    public async Task A_blocking_question_holds()
    {
        var reasons = await ReasonsWithAsync(68401, ItemKinds.Question, """{"blocking":true}""");

        Assert.Equal(["Waiting for you: X-68401-001"], reasons);
    }

    [Fact]
    public async Task A_question_marked_not_blocking_does_not_hold()
    {
        var reasons = await ReasonsWithAsync(68402, ItemKinds.Question, """{"blocking":false}""");

        Assert.Empty(reasons);
    }

    [Fact]
    public async Task A_question_without_the_blocking_field_holds()
    {
        var reasons = await ReasonsWithAsync(68403, ItemKinds.Question, """{"options":["Yes","No"]}""");

        Assert.Equal(["Waiting for you: X-68403-001"], reasons);
    }

    [Fact]
    public async Task A_question_without_data_holds()
    {
        var reasons = await ReasonsWithAsync(68404, ItemKinds.Question, null);

        Assert.Equal(["Waiting for you: X-68404-001"], reasons);
    }

    [Fact]
    public async Task A_fact_proposal_does_not_hold()
    {
        var reasons = await ReasonsWithAsync(68405, ItemKinds.Question, """{"fact":{"project":"shop","claim":"Orders are archived after 30 days"},"blocking":true}""");

        Assert.Empty(reasons);
    }

    [Fact]
    public async Task A_human_task_holds()
    {
        var reasons = await ReasonsWithAsync(68406, ItemKinds.Human, null);

        Assert.Equal(["Waiting for you: X-68406-001"], reasons);
    }

    [Fact]
    public async Task A_time_question_does_not_hold()
    {
        var reasons = await ReasonsWithAsync(68408, ItemKinds.Human, """{"timeSpent":{"executionId":null,"pbiId":68408,"taskId":null}}""");

        Assert.Empty(reasons);
    }

    [Fact]
    public async Task A_finding_does_not_hold()
    {
        var reasons = await ReasonsWithAsync(68407, ItemKinds.Finding, null);

        Assert.Empty(reasons);
    }

    private async Task<List<string>> ReasonsWithAsync(int adoId, string kind, string? data)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = new LocalItem { Id = $"AT-{adoId}-001", Kind = ItemKinds.Planning, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Plan", Status = ItemStatus.Open, Assignee = "agent:*", HeldBy = "[]" };
        var item = new LocalItem { Id = $"X-{adoId}-001", Kind = kind, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "For the person", Status = ItemStatus.Open, Assignee = HumanTasks.Assignee, HeldBy = "[]", Data = data };

        db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = $"PBI {adoId}", AdoState = "Committed", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.InProgress, SyncedAt = DateTime.UtcNow });
        db.LocalItems.AddRange(task, item);
        await db.SaveChangesAsync();

        return await TaskValidation.ValidateAsync(db, task, "planning", [TaskValidation.HumanItems], true, CancellationToken.None);
    }
}
