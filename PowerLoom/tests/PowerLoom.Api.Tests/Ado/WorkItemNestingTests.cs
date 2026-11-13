using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.Domain.Pbis;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Ado;

// Work items nest to any depth (plan AB): the sync takes ADO's parent whatever its level. An item that PowerLoom had before nesting
// began and that sat top-level because its parent was itself a child gets that parent quietly: its [BUG] is recorded as handed over,
// so no flow starts for old work. Any other bug that gets its parent later is new work and starts its flows.
[Collection(PowerLoomCollection.Name)]
public sealed class WorkItemNestingTests(PowerLoomHost host) : IAsyncLifetime
{
    private const int Top = 8810001;
    private const int Child = 8810002;
    private const int OldBug = 8810003;
    private const int NewBug = 8810004;
    private const int Grandchild = 8810005;

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        int[] ids = [Grandchild, NewBug, OldBug, Child, Top];
        var keys = ids.Select(id => id.ToString()).ToList();

        await db.Bugs.Where(bug => ids.Contains(bug.WorkItemId)).ExecuteDeleteAsync();
        await db.StatusHistories.Where(row => row.EntityKind == EntityKind.Pbi && keys.Contains(row.EntityId)).ExecuteDeleteAsync();

        foreach (var id in ids)
            await db.WorkItems.Where(row => row.AdoId == id).ExecuteDeleteAsync();
    }

    [Fact]
    public async Task A_new_item_is_a_child_of_its_ado_parent_at_any_level()
    {
        using var scope = host.Host.Services.CreateScope();

        await SyncAsync(Mapped(Top, "Product Backlog Item", "Top", null));
        await SyncAsync(Mapped(Child, "Task", "Child", Top));
        await SyncAsync(Mapped(Grandchild, "Task", "Grandchild", Child));

        Assert.Equal([(int?)null, Top, Child], await ParentsAsync(scope, Top, Child, Grandchild));
        Assert.Equal([Child, Grandchild], (await PbiChildren.DescendantIdsAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), Top, CancellationToken.None)).Order());
    }

    [Fact]
    public async Task A_bug_that_predates_nesting_and_gets_a_parent_that_is_a_child_is_recorded_as_handed_over_and_a_new_bug_is_not()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SyncAsync(Mapped(Top, "Product Backlog Item", "Top", null));
        await SyncAsync(Mapped(Child, "Task", "Child", Top));
        await SyncAsync(Mapped(OldBug, "Task", OldTitle, Top + 100));
        await MakeOlderThanNestingAsync(db, OldBug);
        await SyncAsync(Mapped(OldBug, "Task", OldTitle, Child, rev: 2));
        await SyncAsync(Mapped(NewBug, "Task", "[BUG] new", Child));

        var old = await db.Bugs.AsNoTracking().SingleAsync(bug => bug.WorkItemId == OldBug);
        var fresh = await db.Bugs.AsNoTracking().SingleAsync(bug => bug.WorkItemId == NewBug);
        var waiting = await Bugs.ToPrepareAsync(db, null, CancellationToken.None);

        Assert.Equal((Child, Bugs.BatchKind, Bugs.BeforeNesting, 1), (old.PbiId, old.HandledKind, old.HandledBatch, old.HandledAppearance));
        Assert.Equal((Child, (string?)null), (fresh.PbiId, fresh.HandledKind));
        Assert.DoesNotContain(waiting, bug => bug.AdoId == OldBug);
        Assert.Contains(waiting, bug => bug.AdoId == NewBug);
    }

    [Fact]
    public async Task A_bug_that_arrives_before_its_parent_is_new_work_when_the_parent_comes_even_if_it_is_older_than_nesting()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SyncAsync(Mapped(OldBug, "Task", OldTitle, Top));
        await MakeOlderThanNestingAsync(db, OldBug);
        await SyncAsync(Mapped(Top, "Product Backlog Item", "Top", null));
        await SyncAsync(Mapped(OldBug, "Task", OldTitle, Top));

        Assert.Contains(await Bugs.ToPrepareAsync(db, null, CancellationToken.None), bug => bug.AdoId == OldBug);
    }

    [Fact]
    public async Task A_bug_made_without_a_parent_and_linked_later_is_new_work_when_it_is_linked()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SyncAsync(Mapped(Top, "Product Backlog Item", "Top", null));
        await SyncAsync(Mapped(Child, "Task", "Child", Top));
        await SyncAsync(Mapped(NewBug, "Task", "[BUG] made without a parent", null));
        await SyncAsync(Mapped(NewBug, "Task", "[BUG] made without a parent", Child, rev: 2));

        var bug = await db.Bugs.AsNoTracking().SingleAsync(row => row.WorkItemId == NewBug);

        Assert.Equal((Child, (string?)null), (bug.PbiId, bug.HandledKind));
        Assert.Contains(await Bugs.ToPrepareAsync(db, null, CancellationToken.None), row => row.AdoId == NewBug);
    }

    private const string OldTitle = "[BUG] old, filed top-level while only top-level PBIs were parents";

    private static async Task MakeOlderThanNestingAsync(PowerLoomDbContext db, int id)
    {
        var startedAt = DateTime.Parse((await GlobalSettings.ReadAsync<string>(db, WorkItemNesting.StartedAtKey, CancellationToken.None))!, null, System.Globalization.DateTimeStyles.RoundtripKind);

        await db.WorkItems.Where(row => row.AdoId == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.CreatedAt, startedAt.AddDays(-1)));
    }

    private static MappedWorkItem Mapped(int id, string type, string title, int? parent, int rev = 1)
    {
        return new MappedWorkItem(id, rev, type, title, "New", null, null, null, 2, null, null, null, parent, [], null, "", "", "", [], $"hash-{id}");
    }

    // One sync of one item, in a scope of its own: the store tracks the rows it reads, as it does in a real sync.
    private async Task SyncAsync(MappedWorkItem item)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var run = new AgentRun { Stage = "sync", Outcome = RunOutcome.Success };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();
        await scope.ServiceProvider.GetRequiredService<WorkItemStore>().UpsertAsync(PowerLoomHost.Vault, run.Id, item, CancellationToken.None);
    }

    private static async Task<List<int?>> ParentsAsync(IServiceScope scope, params int[] ids)
    {
        var rows = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().Where(row => ids.Contains(row.AdoId)).ToListAsync();

        return ids.Select(id => rows.Single(row => row.AdoId == id).ParentId).ToList();
    }
}
