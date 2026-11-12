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

        await WriteNoteAsync(item, noteTemplates, note.Value, cancellation);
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

    private async Task WriteNoteAsync(LocalItem item, NoteTemplateSet noteTemplates, string path, CancellationToken cancellation)
    {
        var names = await VaultAttachments.NamesOfItemAsync(db, item.Id, cancellation);
        var note = new ItemNote(item.Id, item.Kind, 0, item.ParentId, item.Title, Labels.TranslateMemberName(item.Status.ToString()), item.Assignee, item.Body, NoteJson.Element(item.Data), item.Resolution, names, item.CreatedByRun, item.CreatedAt, item.UpdatedAt);

        await files.WriteNoteAsync(item.Vault, path, notesSection => ItemNoteRenderer.Render(noteTemplates, note, notesSection), cancellation);
        item.VaultPath = path;
        await db.SaveChangesAsync(cancellation);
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
        var pending = await db.Attachments.Where(row => row.ItemId == item.Id && row.VaultPath == null).ToListAsync(cancellation);

        foreach (var row in pending)
            await VaultAttachments.WriteFileAsync(files, item.Vault, row, taskFolder, logger, cancellation);

        await db.SaveChangesAsync(cancellation);
    }
}
