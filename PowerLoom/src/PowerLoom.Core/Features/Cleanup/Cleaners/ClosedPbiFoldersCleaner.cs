using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.PullRequests;

namespace PowerLoom.Features.Cleanup.Cleaners;

// A PBI closed or done for longer than the buffer: its backlog folder (notes, tasks, runs, attachments, and the child items
// nested in it), its chat note and its pull requests' review notes move to the backlog's `.trash/`. Only a folder directly
// under pbi/ goes, and only when every child item in it is settled too: a closed child waits in its parent's folder until
// the parent goes, so nothing moves into the trash twice (the trash replaces a stale copy of a path). A folder that still
// holds the notes of a work item outside it (a child re-parented but not moved out yet) stays until that child is rendered
// again, and nothing is trashed while the backlog folder may not be mounted.
// The user's `## Notes` live only in the
// note file (UserNotesFile), so they are saved into work_item first; everything else is in the database already.
public sealed class ClosedPbiFoldersCleaner(PowerLoomDbContext db, BacklogFiles files, PbiNoteWriter notes, BacklogRootCheck root, ILogger<ClosedPbiFoldersCleaner> logger) : IArtefactCleaner, IStorageArea
{
    public const string StoreName = "closed-pbis";
    private const string ChatKind = "pbi";

    public string Store => StoreName;

    public async Task<CleanerResult> CleanAsync(CleanupContext context, CancellationToken cancellation)
    {
        var cutoff = context.CutoffOf(context.Settings.ClosedPbiDays);

        if (cutoff is null)
            return CleanerResult.Off;

        var usable = await root.ForWritingAsync(context.Vault, cancellation);

        if (!usable.Ok)
            return CleanerResult.Skipped(usable.Problem.Detail);

        var actions = new List<CleanupAction>();

        foreach (var pbi in await DuePbisAsync(context.Vault, cutoff.Value, cancellation))
            actions.AddRange(await TrashAsync(context, pbi, cancellation));

        if (actions.Any(action => action.Deleted))
            await notes.WriteIndexAsync(context.Vault, cancellation);

        return new CleanerResult(actions);
    }

    // The vault's whole backlog; its `.trash/` is the trash store's.
    public Task<AreaSize> MeasureAsync(string vault, CancellationToken cancellation)
    {
        var root = files.RootOf(vault);
        var bytes = FolderTree.Files(root).Where(path => !IsTrashed(root, path)).Sum(path => new FileInfo(path).Length);

        return Task.FromResult(new AreaSize(bytes));
    }

    private static bool IsTrashed(string root, string path) =>
        Path.GetRelativePath(root, path).StartsWith($"{BacklogFiles.TrashFolderName}{Path.DirectorySeparatorChar}", StringComparison.Ordinal);

    // Closed or done since before the cutoff (the last status change to it, or ADO's change date for a PBI imported
    // closed), with a folder still in the backlog.
    private async Task<List<ClosedPbi>> DuePbisAsync(string vault, DateTimeOffset cutoff, CancellationToken cancellation)
    {
        var closed = await db.WorkItems.AsNoTracking()
            .Where(pbi => pbi.Vault == vault && pbi.VaultPath != null && pbi.VaultPath.StartsWith("pbi/") && (pbi.PipelineStatus == PipelineStatus.Done || pbi.PipelineStatus == PipelineStatus.Closed))
            .Select(pbi => new { pbi.AdoId, pbi.VaultPath, pbi.AdoChangedAt })
            .ToListAsync(cancellation);
        var ids = closed.Select(pbi => pbi.AdoId.ToString()).ToList();
        var closedAt = await db.StatusHistories.AsNoTracking()
            .Where(row => row.EntityKind == EntityKind.Pbi && ids.Contains(row.EntityId) && (row.ToStatus == "done" || row.ToStatus == "closed"))
            .GroupBy(row => row.EntityId)
            .Select(group => new { Id = group.Key, At = group.Max(row => row.At) })
            .ToDictionaryAsync(row => row.Id, row => row.At, cancellation);

        var due = closed
            .Select(pbi => new ClosedPbi(pbi.AdoId, pbi.VaultPath!, closedAt.TryGetValue(pbi.AdoId.ToString(), out var at) ? at : pbi.AdoChangedAt))
            .Where(pbi => IsTopLevel(pbi.VaultPath) && pbi.ClosedAt is not null && pbi.ClosedAt < cutoff.UtcDateTime && HasFolderOrRefusal(vault, BacklogTree.FolderOf(pbi.VaultPath)))
            .OrderBy(pbi => pbi.AdoId)
            .ToList();

        return await WithoutOpenChildrenAsync(due, cancellation);
    }

    // `pbi/PBI-1-x/PBI-1.md`: the folder is directly under pbi/.
    private static bool IsTopLevel(string notePath) => notePath.Split('/').Length == 3;

    private async Task<List<ClosedPbi>> WithoutOpenChildrenAsync(List<ClosedPbi> due, CancellationToken cancellation)
    {
        var open = await PbiChildren.RootsWithUnsettledDescendantAsync(db, due.Select(pbi => pbi.AdoId).ToList(), cancellation);

        return due.Where(pbi => !open.Contains(pbi.AdoId)).ToList();
    }

    // A refused folder stays due, so the report names it.
    private bool HasFolderOrRefusal(string vault, string folder)
    {
        var found = files.Find(vault, folder);

        return !found.Ok || Directory.Exists(found.Value);
    }

    private async Task<IReadOnlyList<CleanupAction>> TrashAsync(CleanupContext context, ClosedPbi pbi, CancellationToken cancellation)
    {
        var family = await WithNestedChildrenAsync(pbi, cancellation);

        if (await HoldsOtherWorkAsync(context.Vault, pbi, family, cancellation))
            return [];

        var paths = new List<string> { BacklogTree.FolderOf(pbi.VaultPath) };

        paths.AddRange(family.Select(member => BacklogPaths.ChatNotePath(ChatKind, member.AdoId.ToString())));
        paths.AddRange(await ReviewNotesAsync(context.Vault, family.Select(member => member.AdoId).ToHashSet(), cancellation));

        List<string> present;

        // Nothing has moved yet, so a refused path stops this PBI alone and no move goes unreported.
        try
        {
            present = await SaveNotesAndFindPresentAsync(context, family, paths, cancellation);
        }
        catch (UnauthorizedAccessException error)
        {
            return [CleanupAction.Failed(StoreName, BacklogTree.FolderOf(pbi.VaultPath), 0, error.Message)];
        }

        return present.Select(path => Trash(context, path)).ToList();
    }

    private async Task<List<string>> SaveNotesAndFindPresentAsync(CleanupContext context, List<ClosedPbi> family, List<string> paths, CancellationToken cancellation)
    {
        if (!context.DryRun)
        {
            await SaveUserNotesAsync(context.Vault, family, cancellation);
        }

        return paths.Where(Exists(context.Vault)).ToList();
    }

    private async Task<bool> HoldsOtherWorkAsync(string vault, ClosedPbi pbi, List<ClosedPbi> family, CancellationToken cancellation)
    {
        var folder = BacklogTree.FolderOf(pbi.VaultPath);
        var others = await BacklogLiveRows.PathsUnderAsync(db, vault, folder, family.Select(member => member.AdoId).ToList(), cancellation);

        if (others.Count == 0)
            return false;

        logger.LogWarning("cleanup leaves {Folder} in place: {Count} paths of work items outside it are still in it (a child re-parented and not moved yet)", folder, others.Count);

        return true;
    }

    // The PBI and the child items at any depth, each with the note it has: the folder takes all their notes into the trash, so
    // each one's own notes, chat note and review notes go the way the PBI's do.
    private async Task<List<ClosedPbi>> WithNestedChildrenAsync(ClosedPbi pbi, CancellationToken cancellation)
    {
        var childIds = await PbiChildren.DescendantIdsAsync(db, pbi.AdoId, cancellation);
        var children = await db.WorkItems.AsNoTracking().Where(row => childIds.Contains(row.AdoId) && row.VaultPath != null).Select(row => new ClosedPbi(row.AdoId, row.VaultPath!, null)).ToListAsync(cancellation);

        return [pbi, .. children];
    }

    // The review notes of the pull requests that list any of the PBIs (`work_item_ids`, a JSON list of ADO ids).
    private async Task<List<string>> ReviewNotesAsync(string vault, HashSet<int> adoIds, CancellationToken cancellation)
    {
        var prIds = await db.PullRequests.AsNoTracking().Where(pr => pr.Vault == vault).Select(pr => new { pr.Id, pr.WorkItemIds }).ToListAsync(cancellation);

        return prIds.Where(pr => PullRequestWorkItems.Parse(pr.WorkItemIds).Any(adoIds.Contains)).Select(pr => $"reviews/{BacklogPaths.ReviewNoteName(pr.Id)}.md").ToList();
    }

    private async Task SaveUserNotesAsync(string vault, List<ClosedPbi> family, CancellationToken cancellation)
    {
        foreach (var member in family)
            await SaveUserNotesAsync(vault, member, cancellation);
    }

    private async Task SaveUserNotesAsync(string vault, ClosedPbi pbi, CancellationToken cancellation)
    {
        var text = NotesSection.BodyOf(await files.ReadTextAsync(vault, pbi.VaultPath, cancellation));

        if (text.Length == 0)
            return;

        await db.WorkItems.Where(row => row.AdoId == pbi.AdoId).ExecuteUpdateAsync(set => set.SetProperty(row => row.UserNotesMd, text), cancellation);
    }

    private Func<string, bool> Exists(string vault) => path => Directory.Exists(files.PathOf(vault, path)) || File.Exists(files.PathOf(vault, path));

    private CleanupAction Trash(CleanupContext context, string path)
    {
        var bytes = 0L;

        // Each path reports its own failure, so the paths already moved stay in the report.
        try
        {
            bytes = BytesAt(context.Vault, path);

            if (context.DryRun)
            {
                return CleanupAction.Planned(StoreName, path, bytes);
            }

            files.MoveToTrash(context.Vault, path);

            return CleanupAction.Removed(StoreName, path, bytes);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return CleanupAction.Failed(StoreName, path, bytes, error.Message);
        }
    }

    private long BytesAt(string vault, string path)
    {
        var absolute = files.PathOf(vault, path);

        return Directory.Exists(absolute) ? StaleFiles.SizeOf(absolute) : new FileInfo(absolute).Length;
    }
}
