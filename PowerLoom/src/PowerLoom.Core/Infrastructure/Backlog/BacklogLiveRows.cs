using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;

namespace PowerLoom.Infrastructure.Backlog;

// What rows still in PowerLoom name inside a backlog folder: the folders of work items, the notes and task folders of items
// and the uploads. A re-parented child whose move was refused still has its notes in the old parent's folder, so what removes
// or trashes that folder (the delete of a work item, the cleanup of a closed one) keeps those paths or leaves the folder be.
// `ownedBy` are the work items the folder belongs to; their own rows are not listed.
public static class BacklogLiveRows
{
    public static async Task<List<string>> PathsUnderAsync(PowerLoomDbContext db, string vault, string folder, IReadOnlyCollection<int> ownedBy, CancellationToken cancellation)
    {
        var prefix = $"{folder}/";
        var pbis = await db.WorkItems.AsNoTracking()
            .Where(row => row.Vault == vault && row.VaultPath != null && row.VaultPath.StartsWith(prefix) && !ownedBy.Contains(row.AdoId))
            .Select(row => row.VaultPath!)
            .ToListAsync(cancellation);
        var items = await db.LocalItems.AsNoTracking()
            .Where(row => row.Vault == vault && row.VaultPath != null && row.VaultPath.StartsWith(prefix) && (row.PbiId == null || !ownedBy.Contains(row.PbiId.Value)))
            .Select(row => row.VaultPath!)
            .ToListAsync(cancellation);
        var uploads = await db.Attachments.AsNoTracking()
            .Where(row => row.VaultPath != null && row.VaultPath.StartsWith(prefix) && (row.PbiId == null || !ownedBy.Contains(row.PbiId.Value)))
            .Select(row => row.VaultPath!)
            .ToListAsync(cancellation);

        return pbis.Select(BacklogTree.FolderOf).Concat(items).Concat(items.Select(BacklogTree.TaskFolder)).Concat(uploads).Distinct().ToList();
    }
}
