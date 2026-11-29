using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Persistence.Items;

// An item's status change with its history row, in one save (PowerLoom's setItemStatus).
public static class ItemStatusChange
{
    private static readonly ItemStatus[] Closed = [ItemStatus.Done, ItemStatus.Cancelled, ItemStatus.Answered, ItemStatus.Dismissed, ItemStatus.Deleted];
    private static readonly KebabCaseNameTranslator Labels = new();

    public static Task SetAsync(PowerLoomDbContext db, LocalItem item, ItemStatus to, string actor, long? runId, CancellationToken cancellation)
    {
        var now = DateTime.UtcNow;
        var history = HistoryOf(item.Id, item.Status, to, actor, runId);

        item.Status = to;
        item.UpdatedAt = now;
        item.ClosedAt = Closed.Contains(to) ? now : null;
        db.StatusHistories.Add(history);

        return db.SaveChangesAsync(cancellation);
    }

    // The change only while the item is still open or blocked: a task a dispatch claimed (open to in progress) in the meantime is left
    // as the claim made it. The item is read again either way, so the caller sees what the database holds. False when it was left.
    public static async Task<bool> CancelIfWaitingAsync(PowerLoomDbContext db, LocalItem item, string actor, CancellationToken cancellation)
    {
        var from = item.Status;
        var now = DateTime.UtcNow;
        var cancelled = await db.LocalItems.Where(row => row.Id == item.Id && (row.Status == ItemStatus.Open || row.Status == ItemStatus.Blocked))
            .ExecuteUpdateAsync(set => set.SetProperty(row => row.Status, ItemStatus.Cancelled).SetProperty(row => row.UpdatedAt, now).SetProperty(row => row.ClosedAt, now), cancellation);

        await db.Entry(item).ReloadAsync(cancellation);

        if (cancelled == 0)
        {
            return false;
        }

        db.StatusHistories.Add(HistoryOf(item.Id, from, ItemStatus.Cancelled, actor, null));
        await db.SaveChangesAsync(cancellation);

        return true;
    }

    private static StatusHistory HistoryOf(string itemId, ItemStatus from, ItemStatus to, string actor, long? runId)
    {
        return new StatusHistory
        {
            EntityKind = EntityKind.Item,
            EntityId = itemId,
            FromStatus = Labels.TranslateMemberName(from.ToString()),
            ToStatus = Labels.TranslateMemberName(to.ToString()),
            Actor = actor,
            RunId = runId,
        };
    }
}
