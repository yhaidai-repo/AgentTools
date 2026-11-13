using Microsoft.EntityFrameworkCore;
using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Infrastructure.Backlog;

// Moves part of the tree to where BacklogLayout says it now belongs (a re-parented work item with everything in its folder,
// a task that joined a flow execution with its runs and files) and rewrites every stored path under it. Each move returns
// the path to write at: the new one, or the old one when the place is taken, so no note is split from its folder and no
// file is ever replaced or deleted. The file moves first and the stored paths follow in one transaction, so a crash between
// the two leaves the files in the new place and the database in the old one, which the next move plan finishes.
public sealed class BacklogRelocator(PowerLoomDbContext db, BacklogFiles files, ILogger<BacklogRelocator> logger)
{
    public async Task<string> MovePbiAsync(string vault, string fromNote, string toNote, CancellationToken cancellation)
    {
        var from = BacklogTree.FolderOf(fromNote);
        var to = BacklogTree.FolderOf(toNote);

        if (from == to)
            return toNote;

        var moved = files.Move(vault, from, to);

        if (!HasMoved(moved))
        {
            LogStays(from, to, moved);

            return fromNote;
        }

        await RewriteFolderAsync(from, to, cancellation);

        return toNote;
    }

    // An item that is not a task is its note alone.
    public async Task<string> MoveNoteAsync(string vault, string fromNote, string toNote, CancellationToken cancellation)
    {
        var moved = files.Move(vault, fromNote, toNote);

        if (!HasMoved(moved))
        {
            LogStays(fromNote, toNote, moved);

            return fromNote;
        }

        await RewriteNoteAsync(fromNote, toNote, cancellation);

        return toNote;
    }

    // A task is its note and the folder beside it, with the runs and files in it.
    public async Task<string> MoveTaskAsync(string vault, string fromNote, string toNote, CancellationToken cancellation)
    {
        var from = BacklogTree.TaskFolder(fromNote);
        var to = BacklogTree.TaskFolder(toNote);
        var folder = files.Move(vault, from, to);
        var note = folder == MoveResult.TargetTaken ? MoveResult.TargetTaken : files.Move(vault, fromNote, toNote);

        if (note == MoveResult.TargetTaken)
        {
            UndoFolderMove(vault, folder, from, to);
            LogStays(fromNote, toNote, note);

            return fromNote;
        }

        if (!HasMoved(folder) && !HasMoved(note))
        {
            LogStays(fromNote, toNote, note);

            return fromNote;
        }

        await RewriteTaskAsync(from, to, fromNote, toNote, cancellation);

        return toNote;
    }

    // Stored paths under a moved folder: work items, items and uploads keep pointing at their files. All three or none.
    public async Task RewriteFolderAsync(string from, string to, CancellationToken cancellation)
    {
        await InTransactionAsync(() => RewriteFolderRowsAsync(from, to, cancellation), cancellation);
    }

    public async Task RewriteNoteAsync(string from, string to, CancellationToken cancellation)
    {
        await db.LocalItems.Where(item => item.VaultPath == from).ExecuteUpdateAsync(set => set.SetProperty(item => item.VaultPath, to), cancellation);
    }

    public async Task RewriteAttachmentAsync(string from, string to, CancellationToken cancellation)
    {
        await db.Attachments.Where(row => row.VaultPath == from).ExecuteUpdateAsync(set => set.SetProperty(row => row.VaultPath, to), cancellation);
    }

    private async Task RewriteTaskAsync(string fromFolder, string toFolder, string fromNote, string toNote, CancellationToken cancellation)
    {
        await InTransactionAsync(async () =>
        {
            await RewriteFolderRowsAsync(fromFolder, toFolder, cancellation);
            await RewriteNoteAsync(fromNote, toNote, cancellation);
        }, cancellation);
    }

    private async Task RewriteFolderRowsAsync(string from, string to, CancellationToken cancellation)
    {
        var prefix = $"{from}/";
        var target = $"{to}/";

        await db.WorkItems.Where(row => row.VaultPath != null && row.VaultPath.StartsWith(prefix)).ExecuteUpdateAsync(set => set.SetProperty(row => row.VaultPath, row => target + row.VaultPath!.Substring(prefix.Length)), cancellation);
        await db.LocalItems.Where(row => row.VaultPath != null && row.VaultPath.StartsWith(prefix)).ExecuteUpdateAsync(set => set.SetProperty(row => row.VaultPath, row => target + row.VaultPath!.Substring(prefix.Length)), cancellation);
        await db.Attachments.Where(row => row.VaultPath != null && row.VaultPath.StartsWith(prefix)).ExecuteUpdateAsync(set => set.SetProperty(row => row.VaultPath, row => target + row.VaultPath!.Substring(prefix.Length)), cancellation);
    }

    // Joins the transaction the caller has, else makes one.
    private async Task InTransactionAsync(Func<Task> rewrite, CancellationToken cancellation)
    {
        if (db.Database.CurrentTransaction is not null)
        {
            await rewrite();

            return;
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await rewrite();
        await transaction.CommitAsync(cancellation);
    }

    // The stored path follows only a file or folder that is in the new place now. One that is not on disk (a mount that is not
    // there, a note the user deleted) keeps its path: the render writes at the old one, and the old note is not orphaned when
    // the files come back.
    private static bool HasMoved(MoveResult result) => result is MoveResult.Moved or MoveResult.AlreadyThere;

    private void LogStays(string from, string to, MoveResult result)
    {
        logger.LogWarning("{From} stays: {Reason}", from, result == MoveResult.TargetTaken ? $"{to} is taken" : "it is not on disk");
    }

    private void UndoFolderMove(string vault, MoveResult folder, string from, string to)
    {
        if (folder == MoveResult.Moved)
            files.Move(vault, to, from);
    }
}
