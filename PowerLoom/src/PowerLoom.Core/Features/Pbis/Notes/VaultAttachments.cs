using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Infrastructure.Attachments;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Pbis.Notes;

public static class VaultAttachments
{
    public static async Task<IReadOnlyList<VaultAttachment>> ListAsync(PowerLoomDbContext db, int adoId, CancellationToken cancellation)
    {
        var rows = await db.Attachments.AsNoTracking().Where(row => row.PbiId == adoId).OrderBy(row => row.Id).Select(row => new { row.Id, row.FileName, row.SizeBytes, row.PbiId, row.ItemId, row.SourceUrl, row.VaultPath }).ToListAsync(cancellation);

        return rows.Select(row => new VaultAttachment(row.Id, row.FileName, row.ItemId, row.SourceUrl, BacklogPaths.AttachmentRef(row.Id), VaultAttachmentLink.Of(row.Id, row.FileName, row.SizeBytes, row.PbiId, row.ItemId, row.VaultPath))).ToList();
    }

    // How one item's note refers to its uploads (a link to the vault file, or a line for a file that is not copied there).
    public static async Task<IReadOnlyList<string>> LinksOfItemAsync(PowerLoomDbContext db, string itemId, CancellationToken cancellation)
    {
        var rows = await db.Attachments.AsNoTracking().Where(row => row.ItemId == itemId).OrderBy(row => row.Id).Select(row => new { row.Id, row.FileName, row.SizeBytes, row.PbiId, row.ItemId, row.VaultPath }).ToListAsync(cancellation);

        return rows.Select(row => VaultAttachmentLink.Of(row.Id, row.FileName, row.SizeBytes, row.PbiId, row.ItemId, row.VaultPath)).ToList();
    }

    // Copies uploads not yet in the vault: a task's own files into the task's folder, the work item's into its attachments/.
    public static async Task WriteFilesAsync(PowerLoomDbContext db, BacklogFiles files, string vault, PbiPlaces places, IReadOnlyList<LocalItem> items, int adoId, ILogger logger, CancellationToken cancellation)
    {
        var pending = await PendingAsync(db, row => row.PbiId == adoId, cancellation);
        var tasks = items.Where(PbiPlaces.IsTask).ToDictionary(item => item.Id);

        foreach (var row in pending)
            await WriteFileAsync(files, vault, row, ParentFolderOf(row, places, tasks), logger, cancellation);

        await db.SaveChangesAsync(cancellation);
    }

    // The uploads of `owner` that still have to be written, loaded with their bytes only when they are of a type the vault takes.
    public static async Task<IReadOnlyList<Attachment>> PendingAsync(PowerLoomDbContext db, Expression<Func<Attachment, bool>> owner, CancellationToken cancellation)
    {
        var candidates = await db.Attachments.AsNoTracking().Where(owner).Where(row => row.VaultPath == null).Select(row => new { row.Id, row.FileName }).ToListAsync(cancellation);
        var ids = candidates.Where(row => AttachmentLimits.IsWrittenToVault(row.FileName)).Select(row => row.Id).ToList();

        return await db.Attachments.Where(row => ids.Contains(row.Id)).OrderBy(row => row.Id).ToListAsync(cancellation);
    }

    private static string ParentFolderOf(Attachment row, PbiPlaces places, IReadOnlyDictionary<string, LocalItem> tasks)
    {
        return row.ItemId is not null && tasks.TryGetValue(row.ItemId, out var task) ? places.TaskFolderOf(task) : places.Folder;
    }

    public static async Task WriteFileAsync(BacklogFiles files, string vault, Attachment row, string parentFolder, ILogger logger, CancellationToken cancellation)
    {
        if (!AttachmentLimits.IsWrittenToVault(row.FileName))
            return;

        var path = BacklogTree.Check(BacklogTree.AttachmentFile(parentFolder, row.Id, row.FileName));

        if (!path.Ok)
        {
            logger.LogWarning("upload ATT-{AttachmentId} not written to the backlog: {Problem}", row.Id, path.Problem.Detail);

            return;
        }

        await files.WriteOnceAsync(vault, path.Value, row.Content, cancellation);
        row.VaultPath = path.Value;
    }
}
