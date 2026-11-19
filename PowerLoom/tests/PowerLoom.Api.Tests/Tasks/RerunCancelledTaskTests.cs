using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Tasks;

// A cancel is undoable (user decision 2026-11-19): Re-run opens a cancelled agent task again, with a fresh start.
[Collection(PowerLoomCollection.Name)]
public sealed class RerunCancelledTaskTests(PowerLoomHost host)
{
    private const string CancelledId = "RT-CANCELLED-1";
    private const string HumanId = "RT-CANCELLED-2";

    [Fact]
    public async Task A_cancelled_agent_task_reruns_with_a_fresh_start_and_a_cancelled_human_task_is_refused()
    {
        await SeedAsync();

        var reopened = await RerunAsync(CancelledId);
        var refused = await RerunAsync(HumanId);
        var task = await LoadAsync(CancelledId);

        Assert.True(reopened.Ok);
        Assert.Equal((ItemStatus.Open, 0, "[]", null), (task.Status, task.Attempts, task.HeldBy, task.HandedOnAt));
        Assert.Equal((409, $"{HumanId} isn't a finished, cancelled or failed agent task of {ItemScope.PbiLabel(null)}."), (refused.Problem!.Status, refused.Problem.Detail));
    }

    private async Task<Outcome<string>> RerunAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await TaskRerun.RerunAsync(db, null, id, startOver: false, CancellationToken.None);
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(Task(CancelledId, "agent:*", attempts: 2, heldBy: """["A check failed."]"""));
        db.LocalItems.Add(Task(HumanId, "human", attempts: 0, heldBy: "[]"));
        await db.SaveChangesAsync();
    }

    private static LocalItem Task(string id, string assignee, int attempts, string heldBy) =>
        new() { Id = id, Kind = ItemKinds.Research, Vault = PowerLoomHost.Vault, Title = id, Status = ItemStatus.Cancelled, Assignee = assignee, Attempts = attempts, HeldBy = heldBy, HandedOnAt = DateTime.UtcNow };

    private async Task<LocalItem> LoadAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }
}
