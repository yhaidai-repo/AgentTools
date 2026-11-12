using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Features.Pbis.Notes.Templating;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Pbis.Notes;

// Shared by Prepare and the render after a change, so a PBI note always looks the same whichever path wrote it.
public sealed class PbiNoteWriter(PowerLoomDbContext db, BacklogFiles files, IWorkItemLinks links, BacklogLayout layout, BacklogRelocator relocator, BacklogRootCheck root, NoteTemplates templates, ILogger<PbiNoteWriter> logger)
{
    private static readonly KebabCaseNameTranslator Labels = new();

    // Writes the note in the work item's folder (inside its parent's), moving the folder first when the parent changed, and
    // stores the note's path; returns the path, or why nothing was written: the backlog folder may not be mounted, or the work
    // item has no place.
    public async Task<Outcome<string>> WritePbiAsync(WorkItem row, PipelineStatus status, CancellationToken cancellation)
    {
        var usable = await root.ForWritingAsync(row.Vault, cancellation);

        if (!usable.Ok)
            return usable;

        var place = await PlaceAsync(row, cancellation);

        if (!place.Ok)
            return place;

        var vaultPath = place.Value;
        var note = await ToNoteAsync(row, status, cancellation);
        var template = PbiNoteRenderer.TemplateFor(await templates.LoadAsync(row.Vault, cancellation), note);
        var regions = await PipelineRegions.BuildAsync(db, row.AdoId, cancellation);

        await files.WriteNoteAsync(row.Vault, vaultPath, notesSection => PbiNoteRenderer.Render(template, note, notesSection, regions), cancellation);
        await db.WorkItems.Where(item => item.AdoId == row.AdoId).ExecuteUpdateAsync(set => set.SetProperty(item => item.VaultPath, vaultPath), cancellation);

        return Outcome<string>.Success(vaultPath);
    }

    public async Task WriteIndexAsync(string vault, CancellationToken cancellation)
    {
        var usable = await root.ForWritingAsync(vault, cancellation);

        if (!usable.Ok)
        {
            logger.LogWarning("index of vault {Vault} not written: {Reason}", vault, usable.Problem.Detail);

            return;
        }

        var rows = await db.WorkItems.AsNoTracking()
            .Where(row => row.Vault == vault && row.VaultPath != null)
            .OrderBy(row => row.BacklogPriority).ThenBy(row => row.AdoId)
            .Select(row => new { row.AdoId, row.Title, row.AdoState, row.PipelineStatus, row.IterationPath })
            .ToListAsync(cancellation);
        var index = rows.Select(row => new IndexRow(row.AdoId, row.Title, row.AdoState, Labels.TranslateMemberName(row.PipelineStatus.ToString()), row.IterationPath)).ToList();

        await files.WriteNoteAsync(vault, BacklogPaths.IndexPath, notesSection => BacklogIndexRenderer.Render(index, notesSection), cancellation);
    }

    private async Task<Outcome<string>> PlaceAsync(WorkItem row, CancellationToken cancellation)
    {
        var folder = await layout.PbiFolderAsync(new PbiPlace(row.AdoId, row.Title, row.ParentId, row.VaultPath, row.Vault), cancellation);
        var wanted = folder.Ok ? BacklogTree.Check(BacklogTree.PbiNote(folder.Value, row.AdoId)) : folder;

        if (!wanted.Ok)
            return KeptOrRefused(row, wanted);

        if (row.VaultPath is null || row.VaultPath == wanted.Value)
            return wanted;

        return Outcome<string>.Success(await relocator.MovePbiAsync(row.Vault, row.VaultPath, wanted.Value, cancellation));
    }

    // A work item whose place cannot be worked out keeps the valid path it has; one with none is refused with the reason.
    private Outcome<string> KeptOrRefused(WorkItem row, Outcome<string> refused)
    {
        if (row.VaultPath is null || !BacklogTree.Check(row.VaultPath).Ok)
            return refused;

        logger.LogWarning("PBI-{AdoId} keeps {Path}: {Problem}", row.AdoId, row.VaultPath, refused.Problem!.Detail);

        return Outcome<string>.Success(row.VaultPath);
    }

    private async Task<PbiNote> ToNoteAsync(WorkItem row, PipelineStatus status, CancellationToken cancellation)
    {
        var tags = row.Tags is null ? [] : row.Tags.Split(';', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);

        return new PbiNote(
            row.AdoId,
            row.Title,
            row.Type,
            row.AdoState,
            await links.WorkItemUrlAsync(row.Vault, row.AdoId, row.Source, cancellation) ?? "",
            Labels.TranslateMemberName(status.ToString()),
            row.IterationPath,
            row.AreaPath,
            row.AssignedTo,
            row.Priority,
            tags,
            row.DescriptionMd,
            row.AcceptanceCriteriaMd,
            row.ExtraFieldsMd,
            row.DiscussionMd,
            row.ParentId,
            row.CreatedAt,
            row.AdoChangedAt ?? row.SyncedAt);
    }
}
