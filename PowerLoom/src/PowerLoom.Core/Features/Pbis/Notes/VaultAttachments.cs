using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Pbis.Notes;

public static class VaultAttachments
{
    public static async Task<IReadOnlyList<VaultAttachment>> ListAsync(PowerLoomDbContext db, int adoId, CancellationToken cancellation)
    {
        var rows = await db.Attachments.AsNoTracking().Where(row => row.PbiId == adoId).OrderBy(row => row.Id).Select(row => new { row.Id, row.FileName, row.ItemId, row.SourceUrl, row.VaultPath }).ToListAsync(cancellation);

        return rows.Select(row => new VaultAttachment(row.Id, row.FileName, row.ItemId, row.SourceUrl, BacklogPaths.AttachmentRef(row.Id), NameOnDisk(row.Id, row.FileName, row.VaultPath))).ToList();
    }

    // The vault file names of one item's uploads, for its note.
    public static async Task<IReadOnlyList<string>> NamesOfItemAsync(PowerLoomDbContext db, string itemId, CancellationToken cancellation)
    {
        var rows = await db.Attachments.AsNoTracking().Where(row => row.ItemId == itemId).OrderBy(row => row.Id).Select(row => new { row.Id, row.FileName, row.VaultPath }).ToListAsync(cancellation);

        return rows.Select(row => NameOnDisk(row.Id, row.FileName, row.VaultPath)).ToList();
    }

    // Copies uploads not yet in the vault: a task's own files into the task's folder, the work item's into its attachments/.
    public static async Task WriteFilesAsync(PowerLoomDbContext db, BacklogFiles files, string vault, PbiPlaces places, IReadOnlyList<LocalItem> items, int adoId, ILogger logger, CancellationToken cancellation)
    {
        var pending = await db.Attachments.Where(row => row.PbiId == adoId && row.VaultPath == null).ToListAsync(cancellation);
        var tasks = items.Where(PbiPlaces.IsTask).ToDictionary(item => item.Id);

        foreach (var row in pending)
            await WriteFileAsync(files, vault, row, ParentFolderOf(row, places, tasks), logger, cancellation);

        await db.SaveChangesAsync(cancellation);
    }

    // The name the file has in the vault: the one it was written under, else the one it will get.
    private static string NameOnDisk(int id, string fileName, string? vaultPath) => vaultPath is null ? BacklogTree.AttachmentFileName(id, fileName) : vaultPath[(vaultPath.LastIndexOf('/') + 1)..];

    private static string ParentFolderOf(Attachment row, PbiPlaces places, IReadOnlyDictionary<string, LocalItem> tasks)
    {
        return row.ItemId is not null && tasks.TryGetValue(row.ItemId, out var task) ? places.TaskFolderOf(task) : places.Folder;
    }

    public static async Task WriteFileAsync(BacklogFiles files, string vault, Attachment row, string parentFolder, ILogger logger, CancellationToken cancellation)
    {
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
