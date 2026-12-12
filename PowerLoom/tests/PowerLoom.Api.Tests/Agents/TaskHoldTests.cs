using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Agents;

// The dispatcher checks every held task on every pass; a hold the task already carries is not written again, and a hold is never a change of
// the task (its updated_at stays), or the flow ticker would take every dispatch for news.
[Collection(PowerLoomCollection.Name)]
public sealed class TaskHoldTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string TaskId = "hold-test-001";

    public async Task InitializeAsync()
    {
        await RemoveSeededRowAsync();

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = TaskId, Kind = ItemKinds.Research, Vault = PowerLoomHost.Vault, Title = TaskId, Status = ItemStatus.Open, Assignee = "agent:*", HeldBy = "[]", UpdatedAt = DateTime.UtcNow.AddHours(-1) });
        await db.SaveChangesAsync();
    }

    public async Task DisposeAsync() => await RemoveSeededRowAsync();

    [Fact]
    public async Task A_hold_the_task_already_carries_writes_nothing_and_a_different_one_replaces_it()
    {
        var first = await HoldAsync(["Waiting for HT-1"]);
        var again = await HoldAsync(["Waiting for HT-1"]);
        var added = await HoldAsync(["Waiting for HT-1", "Waiting for HT-2"]);
        var cleared = await HoldAsync([]);
        var clearedAgain = await HoldAsync([]);

        Assert.Equal([1, 0, 1, 1, 0], [first, again, added, cleared, clearedAgain]);
    }

    [Fact]
    public async Task A_hold_keeps_the_reasons_it_was_given_and_leaves_the_tasks_updated_at_alone()
    {
        var before = await LoadAsync();

        await HoldAsync(["Waiting for HT-1", "Needs web access"]);

        var after = await LoadAsync();

        Assert.Equal(["Waiting for HT-1", "Needs web access"], JsonSerializer.Deserialize<string[]>(after.HeldBy)!);
        Assert.Equal(before.UpdatedAt, after.UpdatedAt);
    }

    private async Task<int> HoldAsync(IReadOnlyList<string> reasons)
    {
        using var scope = host.Host.Services.CreateScope();

        return await TaskClaims.HoldAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), TaskId, reasons, CancellationToken.None);
    }

    private async Task<LocalItem> LoadAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == TaskId);
    }

    private async Task RemoveSeededRowAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == TaskId).ExecuteDeleteAsync();
    }
}
