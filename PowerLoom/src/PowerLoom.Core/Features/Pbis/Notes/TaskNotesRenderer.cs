using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Features.Pbis.Notes.Templating;
using PowerLoom.Features.Pbis.Notes.Templating.Models;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Pbis.Notes;

// The notes of a task that belongs to no PBI, in the backlog's tasks/: its note, the result of each run and its input files.
// PbiNotesRenderer does the same for the tasks of a PBI.
public sealed class TaskNotesRenderer(PowerLoomDbContext db, BacklogFiles files, BacklogRootCheck root, NoteTemplates templates, ILogger<TaskNotesRenderer> logger)
{
    private static readonly KebabCaseNameTranslator Labels = new();

    public async Task RenderAsync(string itemId, CancellationToken cancellation)
    {
        var item = await db.LocalItems.SingleOrDefaultAsync(row => row.Id == itemId && row.PbiId == null, cancellation);

        if (item is null || !IsRendered(item))
            return;

        var usable = await root.ForWritingAsync(item.Vault, cancellation);

        if (!usable.Ok)
        {
            logger.LogWarning("task {ItemId} not rendered: {Problem}", itemId, usable.Problem.Detail);

            return;
        }

        if (item.Status == ItemStatus.Deleted)
        {
            RemoveNote(item);
            await db.SaveChangesAsync(cancellation);

            return;
        }

        var note = BacklogLayout.TaskOnlyNote(item);

        if (!note.Ok)
        {
            logger.LogWarning("task {ItemId} not rendered: {Problem}", itemId, note.Problem.Detail);

            return;
        }

        var noteTemplates = await templates.LoadAsync(item.Vault, cancellation);

        if (!await WriteNoteAsync(item, noteTemplates, note.Value, cancellation))
        {
            return;
        }

        await WriteResultsAsync(item, noteTemplates, note.Value, cancellation);
        await WriteFilesAsync(item, BacklogTree.TaskFolder(note.Value), cancellation);
    }

    // A task of the tasks/ tree; the meetings and any other item whose note PowerLoom keeps elsewhere are not.
    private static bool IsRendered(LocalItem item) => TaskActions.IsTask(item.Kind) && (item.VaultPath is null || item.VaultPath.StartsWith($"{BacklogTree.TaskRoot}/"));

    private void RemoveNote(LocalItem item)
    {
        if (item.VaultPath is null)
            return;

        files.Remove(item.Vault, item.VaultPath);
        item.VaultPath = null;
    }

    // False when the task's row was deleted while it was being rendered: nothing of it is left to render.
    private async Task<bool> WriteNoteAsync(LocalItem item, NoteTemplateSet noteTemplates, string path, CancellationToken cancellation)
    {
        var links = await VaultAttachments.LinksOfItemAsync(db, item.Id, cancellation);
        var note = new ItemNote(item.Id, item.Kind, 0, item.ParentId, item.Title, Labels.TranslateMemberName(item.Status.ToString()), item.Assignee, item.Body, NoteJson.Element(item.Data), item.Resolution, links, item.CreatedByRun, item.CreatedAt, item.UpdatedAt);

        await files.WriteNoteAsync(item.Vault, path, notesSection => ItemNoteRenderer.Render(noteTemplates, note, notesSection), cancellation);
        item.VaultPath = path;

        return await TrySavePathAsync(item, path, cancellation);
    }

    private async Task<bool> TrySavePathAsync(LocalItem item, string path, CancellationToken cancellation)
    {
        try
        {
            await db.SaveChangesAsync(cancellation);

            return true;
        }
        catch (DbUpdateConcurrencyException error)
        {
            logger.LogWarning(error, "task {ItemId} deleted while it was rendered: removing its note {Path}", item.Id, path);
            RemoveOrphanedNote(item.Vault, item.Id, path);

            // Left tracked, the next save of this message (Wolverine's transaction saves too) would fail the same way.
            db.Entry(item).State = EntityState.Detached;

            return false;
        }
    }

    private void RemoveOrphanedNote(string vault, string itemId, string path)
    {
        try
        {
            files.Remove(vault, path);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(error, "task {ItemId}: the note {Path} of the deleted task could not be removed", itemId, path);
        }
    }

    private async Task WriteResultsAsync(LocalItem item, NoteTemplateSet noteTemplates, string notePath, CancellationToken cancellation)
    {
        var results = await db.RunResults.AsNoTracking().Where(row => row.TaskId == item.Id).OrderBy(row => row.CreatedAt).ToListAsync(cancellation);

        foreach (var result in results)
            await WriteResultAsync(item.Vault, noteTemplates, BacklogTree.TaskFolder(notePath), result, cancellation);
    }

    private async Task WriteResultAsync(string vault, NoteTemplateSet noteTemplates, string taskFolder, RunResult result, CancellationToken cancellation)
    {
        var path = BacklogTree.Check(BacklogTree.ResultNote(taskFolder, result.RunId, result.Id));
        var note = new ResultNote(0, result.Id, result.RunId, result.TaskId, result.Agent, result.Status, result.Body, NoteJson.List<ResultEvidence>(result.Evidence), result.CreatedAt);

        if (!path.Ok)
        {
            logger.LogWarning("result {ResultId} not rendered: {Problem}", result.Id, path.Problem.Detail);

            return;
        }

        await files.WriteNoteAsync(vault, path.Value, notesSection => ResultNoteRenderer.Render(noteTemplates.Result, note, notesSection), cancellation);
    }

    private async Task WriteFilesAsync(LocalItem item, string taskFolder, CancellationToken cancellation)
    {
        var pending = await VaultAttachments.PendingAsync(db, row => row.ItemId == item.Id, cancellation);

        foreach (var row in pending)
            await VaultAttachments.WriteFileAsync(files, item.Vault, row, taskFolder, logger, cancellation);

        await db.SaveChangesAsync(cancellation);
    }
}
