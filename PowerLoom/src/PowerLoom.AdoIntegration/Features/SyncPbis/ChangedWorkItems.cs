using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.Persistence;

namespace PowerLoom.AdoIntegration.Features.SyncPbis;

// The ids of a sync window whose full content is worth fetching. The revision is read first, for the whole window and cheaply; the
// full read covers what is new, what ADO changed since (its revision moved), the scope's own items, and the mirrors that still miss
// a late field or their parent (WorkItemStore fills those without an ADO change).
public sealed class ChangedWorkItems(PowerLoomDbContext db)
{
    public async Task<IReadOnlyList<int>> SelectAsync(IReadOnlyList<int> ids, IReadOnlyCollection<int> scopeIds, IAdoClient client, CancellationToken cancellation)
    {
        if (ids.Count == 0)
            return [];

        var mirrors = await MirrorsAsync(ids, cancellation);
        var revisions = await client.GetWorkItemsAsync(ids, [AdoFields.Rev], cancellation);
        var scope = scopeIds.ToHashSet();

        return revisions.Where(item => NeedsFullRead(item, mirrors.GetValueOrDefault(item.Id), scope)).Select(item => item.Id).Order().ToList();
    }

    private async Task<Dictionary<int, WorkItemMirror>> MirrorsAsync(IReadOnlyList<int> ids, CancellationToken cancellation)
    {
        return await db.WorkItems.AsNoTracking()
            .Where(item => ids.Contains(item.AdoId))
            .Select(item => new WorkItemMirror(item.AdoId, item.Rev, item.ExtraFieldsMd != null && item.AttachedFiles != null && item.ParentId != null))
            .ToDictionaryAsync(mirror => mirror.AdoId, cancellation);
    }

    private static bool NeedsFullRead(AdoWorkItem item, WorkItemMirror? mirror, HashSet<int> scope)
    {
        return mirror is null || mirror.Rev != item.Rev || !mirror.IsComplete || scope.Contains(item.Id);
    }
}
