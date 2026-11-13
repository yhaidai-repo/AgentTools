using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Features.Pbis.Notes.Templating;
using PowerLoom.Features.Pbis.Notes.Templating.Models;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Pbis.Notes;

// The one safe way to update the vault for a PBI: nothing but its database state is written (PowerLoom's publishPbi). Its
// agents' drafts first (a rejected one becomes a human task, which the notes then show), then its notes: refinement
// note, design note, item notes, every run's result note, the PBI note's regions and the index (unchanged files are
// skipped). Every path comes from BacklogTree through BacklogLayout; a note whose place changed is moved there first.
public sealed class PbiNotesRenderer(PowerLoomDbContext db, BacklogFiles files, PbiNoteWriter notes, DraftWriter drafts, BacklogLayout layout, BacklogRelocator relocator, NoteTemplates templates, ILogger<PbiNotesRenderer> logger)
{
    private static readonly KebabCaseNameTranslator Labels = new();

    public async Task RenderAsync(int adoId, CancellationToken cancellation)
    {
        await drafts.WriteAsync(adoId, cancellation);

        var row = await db.WorkItems.AsNoTracking().SingleOrDefaultAsync(item => item.AdoId == adoId, cancellation);

        // Every synced PBI gets its note, so agents and chats read its ADO content before it is prepared; Prepare only
        // starts refinement (user decision 2026-10-15).
        if (row is null)
            return;

        var written = await notes.WritePbiAsync(row, row.PipelineStatus, cancellation);

        if (!written.Ok)
        {
            logger.LogWarning("notes PBI-{AdoId} not rendered: {Problem}", adoId, written.Problem.Detail);

            return;
        }

        await RenderFolderAsync(row, BacklogTree.FolderOf(written.Value), cancellation);
        await notes.WriteIndexAsync(row.Vault, cancellation);
    }

    private async Task RenderFolderAsync(WorkItem row, string folder, CancellationToken cancellation)
    {
        var items = await db.LocalItems.Where(item => item.PbiId == row.AdoId).ToListAsync(cancellation);
        var places = await layout.PlacesAsync(folder, items, cancellation);

        var noteTemplates = await templates.LoadAsync(row.Vault, cancellation);

        await VaultAttachments.WriteFilesAsync(db, files, row.Vault, places, items, row.AdoId, logger, cancellation);

        var attachments = await VaultAttachments.ListAsync(db, row.AdoId, cancellation);

        await WriteRefinementAsync(row.Vault, folder, row.AdoId, cancellation);
        await WriteDesignAsync(row.Vault, folder, row.AdoId, cancellation);
        await WriteItemsAsync(row.Vault, noteTemplates, places, items, row.AdoId, attachments, cancellation);
        await WriteResultsAsync(row.Vault, noteTemplates, places, items, row.AdoId, cancellation);
        // The handoff note moved to the chat notes (chats/pbi-<id>.md, 2026-10-11): one from before is removed.
        files.Remove(row.Vault, BacklogTree.ImplementNote(folder, row.AdoId));
    }

    private async Task WriteRefinementAsync(string vault, string folder, int adoId, CancellationToken cancellation)
    {
        var latest = await db.Refinements.AsNoTracking().Where(row => row.PbiId == adoId).OrderByDescending(row => row.Version).FirstOrDefaultAsync(cancellation);

        if (latest is null)
            return;

        var note = new RefinementNote(adoId, latest.Version, latest.RunId, latest.CreatedAt, latest.Summary,
            NoteJson.List<string>(latest.ScopeIn), NoteJson.List<string>(latest.ScopeOut), NoteJson.List<AcceptanceGap>(latest.AcGaps), NoteJson.List<string>(latest.Dependencies),
            NoteJson.List<RepoReason>(latest.Repos), NoteJson.List<string>(latest.Assumptions), NoteJson.List<RelevantDoc>(latest.RelevantDocs), NoteJson.List<string>(latest.DocsRead),
            await PbiEstimates.OfRunAsync(db, latest.RunId, cancellation),
            NoteJson.Object<RefinementDetails>(latest.Details));

        await files.WriteNoteAsync(vault, BacklogTree.RefinementNote(folder, adoId), notesSection => RefinementNoteRenderer.Render(note, notesSection), cancellation);
    }

    private async Task WriteDesignAsync(string vault, string folder, int adoId, CancellationToken cancellation)
    {
        var latest = await db.Designs.AsNoTracking().Where(row => row.PbiId == adoId).OrderByDescending(row => row.Version).FirstOrDefaultAsync(cancellation);

        if (latest is null)
            return;

        var note = new DesignNote(adoId, latest.Version, latest.RunId, latest.CreatedAt, latest.Approach,
            NoteJson.List<DesignAlternative>(latest.Alternatives), NoteJson.List<Domain.Pbis.Models.DesignPlanStep>(latest.Plan), NoteJson.List<DesignRisk>(latest.Risks), NoteJson.List<Domain.Pbis.Models.DesignTest>(latest.Tests),
            NoteJson.List<string>(latest.Assumptions), await PbiEstimates.OfRunAsync(db, latest.RunId, cancellation));

        await files.WriteNoteAsync(vault, BacklogTree.DesignNote(folder, adoId), notesSection => DesignNoteRenderer.Render(note, notesSection), cancellation);
    }

    // Every run's result, one note each in its run's folder under its task (user decision 2026-10-22): a task's history stays
    // readable. A result whose task is gone stays with the work item.
    private async Task WriteResultsAsync(string vault, NoteTemplateSet noteTemplates, PbiPlaces places, IReadOnlyList<LocalItem> items, int adoId, CancellationToken cancellation)
    {
        var results = await db.RunResults.AsNoTracking().Where(row => row.PbiId == adoId).OrderBy(row => row.CreatedAt).ToListAsync(cancellation);
        var tasks = items.Where(PbiPlaces.IsTask).ToDictionary(item => item.Id);

        foreach (var result in results)
            await WriteResultAsync(vault, noteTemplates, places, tasks, result, cancellation);
    }

    private async Task WriteResultAsync(string vault, NoteTemplateSet noteTemplates, PbiPlaces places, IReadOnlyDictionary<string, LocalItem> tasks, RunResult result, CancellationToken cancellation)
    {
        var path = ResultPathOf(places, tasks, result);

        if (!path.Ok)
        {
            logger.LogWarning("result {ResultId} not rendered: {Problem}", result.Id, path.Problem.Detail);

            return;
        }

        var note = new ResultNote(result.PbiId ?? 0, result.Id, result.RunId, result.TaskId, result.Agent, result.Status, result.Body, NoteJson.List<ResultEvidence>(result.Evidence), result.CreatedAt);

        await files.WriteNoteAsync(vault, path.Value, notesSection => ResultNoteRenderer.Render(noteTemplates.Result, note, notesSection), cancellation);
    }

    private static Outcome<string> ResultPathOf(PbiPlaces places, IReadOnlyDictionary<string, LocalItem> tasks, RunResult result)
    {
        var isOfTask = result.TaskId is not null && tasks.ContainsKey(result.TaskId);
        var path = isOfTask ? BacklogTree.ResultNote(places.TaskFolderOf(tasks[result.TaskId!]), result.RunId, result.Id) : BacklogTree.OrphanResultNote(places.Folder, result.RunId, result.Id);

        return BacklogTree.Check(path);
    }

    private async Task WriteItemsAsync(string vault, NoteTemplateSet noteTemplates, PbiPlaces places, IReadOnlyList<LocalItem> items, int adoId, IReadOnlyList<VaultAttachment> attachments, CancellationToken cancellation)
    {
        foreach (var item in items)
            await PublishItemAsync(vault, noteTemplates, places, item, attachments.Where(entry => entry.ItemId == item.Id).Select(entry => entry.VaultName).ToList(), adoId, cancellation);

        await db.SaveChangesAsync(cancellation);
    }

    private async Task PublishItemAsync(string vault, NoteTemplateSet noteTemplates, PbiPlaces places, LocalItem item, IReadOnlyList<string> attachments, int adoId, CancellationToken cancellation)
    {
        if (item.Status == ItemStatus.Deleted)
        {
            RemoveItemNote(vault, item);

            return;
        }

        await WriteItemAsync(vault, noteTemplates, places, item, attachments, adoId, cancellation);
    }

    // A deleted item leaves the vault: its note goes, and the PBI note's table no longer lists it. Its runs and files stay in
    // its folder: its results are history, and only deleting the work item removes them.
    private void RemoveItemNote(string vault, LocalItem item)
    {
        if (item.VaultPath is null)
            return;

        files.Remove(vault, item.VaultPath);
        item.VaultPath = null;
    }

    private async Task WriteItemAsync(string vault, NoteTemplateSet noteTemplates, PbiPlaces places, LocalItem item, IReadOnlyList<string> attachments, int adoId, CancellationToken cancellation)
    {
        var wanted = places.NoteOf(item);

        if (!wanted.Ok)
        {
            logger.LogWarning("item {ItemId} not rendered: {Problem}", item.Id, wanted.Problem.Detail);

            return;
        }

        var path = await SettleAsync(vault, item, wanted.Value, cancellation);
        var note = new ItemNote(item.Id, item.Kind, adoId, item.ParentId, item.Title, Labels.TranslateMemberName(item.Status.ToString()), item.Assignee, item.Body, NoteJson.Element(item.Data), item.Resolution, attachments, item.CreatedByRun, item.CreatedAt, item.UpdatedAt);

        await files.WriteNoteAsync(vault, path, notesSection => ItemNoteRenderer.Render(noteTemplates, note, notesSection), cancellation);
        item.VaultPath = path;
    }

    // The path to write at: where the item belongs now, after its note (and for a task its folder) moved there.
    private Task<string> SettleAsync(string vault, LocalItem item, string wanted, CancellationToken cancellation)
    {
        if (item.VaultPath is null || item.VaultPath == wanted)
            return Task.FromResult(wanted);

        return PbiPlaces.IsTask(item) ? relocator.MoveTaskAsync(vault, item.VaultPath, wanted, cancellation) : relocator.MoveNoteAsync(vault, item.VaultPath, wanted, cancellation);
    }
}
