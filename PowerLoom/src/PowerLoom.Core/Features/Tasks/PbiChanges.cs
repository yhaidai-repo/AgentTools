using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Persistence;
using Wolverine;

namespace PowerLoom.Features.Tasks;

// After an item change on a PBI: its status follows its tasks, and its notes are rendered on the vault's queue.
public static class PbiChanges
{
    public static async Task PublishAsync(PowerLoomDbContext db, IMessageBus bus, int? adoId, string actor, CancellationToken cancellation)
    {
        if (adoId is null)
            return;

        var vault = await db.WorkItems.AsNoTracking().Where(row => row.AdoId == adoId).Select(row => row.Vault).SingleOrDefaultAsync(cancellation);

        if (vault is null)
            return;

        await PbiStatusSync.RecalculateAsync(db, adoId.Value, actor, cancellation);
        await bus.PublishAsync(new PbiChanged(vault, adoId.Value));
        await PublishBugsOfBatchesAsync(db, bus, vault, adoId.Value, actor, cancellation);
    }

    // After a change to one task: its PBI's notes, or, for a task without a PBI, its own.
    public static async Task PublishItemAsync(PowerLoomDbContext db, IMessageBus bus, int? adoId, string itemId, string actor, CancellationToken cancellation)
    {
        if (adoId is not null)
        {
            await PublishAsync(db, bus, adoId, actor, cancellation);

            return;
        }

        var vault = await db.LocalItems.AsNoTracking().Where(item => item.Id == itemId).Select(item => item.Vault).SingleOrDefaultAsync(cancellation);

        if (vault is not null)
            await bus.PublishAsync(new TaskChanged(vault, itemId));
    }

    // The bugs a legacy batch task of this PBI lists follow it: the ones whose status changed show it in their notes.
    private static async Task PublishBugsOfBatchesAsync(PowerLoomDbContext db, IMessageBus bus, string vault, int adoId, string actor, CancellationToken cancellation)
    {
        foreach (var bugId in await PbiStatusSync.RecalculateBugsOfBatchesAsync(db, adoId, actor, cancellation))
            await bus.PublishAsync(new PbiChanged(vault, bugId));
    }

    // A change that reached its child items too (finish, close): their notes show it as well.
    public static async Task PublishWithChildrenAsync(PowerLoomDbContext db, IMessageBus bus, int adoId, string actor, CancellationToken cancellation)
    {
        await PublishAsync(db, bus, adoId, actor, cancellation);

        foreach (var childId in await PbiChildren.DescendantIdsAsync(db, adoId, cancellation))
            await PublishAsync(db, bus, childId, actor, cancellation);
    }
}
