using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Infrastructure.Backlog.Moving.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Infrastructure.Backlog.Moving;

// Decides every move that takes a vault's backlog from the layout of stage 1 to the tree, from what the database holds and
// what is on disk now, without touching either. A step is only planned when its target is a valid path, no other step has
// that target and nothing is there already; anything else is skipped with its reason and stays where it is. A second plan,
// made after the moves, has no steps. Folder steps come first, parents before their children, and every later step starts
// from where the folder steps will have put its path (Rebase). A move that crashed after the file was moved (the file is at
// the target, the stored path names the source) is planned as a step that only rewrites the stored path.
public sealed class BacklogMovePlanner(BacklogMoveData data, Func<string, bool> exists)
{
    private readonly List<BacklogMoveStep> steps = [];
    private readonly List<BacklogMoveSkip> skipped = [];
    private readonly HashSet<string> targets = [];
    private readonly HashSet<int> inLoop = [];
    private readonly Dictionary<int, string> currentFolders = [];
    private readonly Dictionary<int, string> placedFolders = [];

    public BacklogMovePlan Plan()
    {
        var byId = data.Pbis.ToDictionary(pbi => pbi.AdoId);

        inLoop.UnionWith(LoopMembers(byId));

        foreach (var pbi in data.Pbis.OrderBy(pbi => pbi.AdoId))
            PlaceFolder(pbi, byId);

        foreach (var pbi in data.Pbis.OrderBy(pbi => pbi.AdoId))
            PlaceContents(pbi);

        return new BacklogMovePlan(steps, skipped);
    }

    // The folder the work item ends up in: its desired one inside its parent's placed folder, or the one it has when it cannot move.
    private string PlaceFolder(PbiPlace pbi, IReadOnlyDictionary<int, PbiPlace> byId)
    {
        if (placedFolders.TryGetValue(pbi.AdoId, out var placed))
            return placed;

        var current = BacklogTree.FolderOf(pbi.VaultPath!);

        currentFolders[pbi.AdoId] = current;

        if (inLoop.Contains(pbi.AdoId))
            return placedFolders[pbi.AdoId] = Skip(Rebase(current), $"PBI-{pbi.AdoId} is in a loop of parents; it stays where it is");

        var parentFolder = ParentFolder(pbi, byId);
        var desired = BacklogTree.PbiFolderFor(parentFolder, pbi.AdoId, BacklogTree.SlugOf(current) ?? BacklogTree.Slug(pbi.Title), Rebase(current));

        placedFolders[pbi.AdoId] = Decide(pbi, current, desired);

        return placedFolders[pbi.AdoId];
    }

    private string? ParentFolder(PbiPlace pbi, IReadOnlyDictionary<int, PbiPlace> byId)
    {
        return ParentOf(pbi, byId) is { } parent ? PlaceFolder(parent, byId) : null;
    }

    private static PbiPlace? ParentOf(PbiPlace pbi, IReadOnlyDictionary<int, PbiPlace> byId)
    {
        if (pbi.ParentId is not { } parentId || !byId.TryGetValue(parentId, out var parent))
            return null;

        return parent.Vault == pbi.Vault ? parent : null;
    }

    // The work items on a loop of parents (itself, A and B, A and B and C, ...). Like BacklogLayout, the plan places none of
    // them: they stay where they are, and the work items below them are placed in the folders they have.
    private static HashSet<int> LoopMembers(IReadOnlyDictionary<int, PbiPlace> byId)
    {
        var members = new HashSet<int>();

        foreach (var start in byId.Values)
            members.UnionWith(LoopFrom(start, byId));

        return members;
    }

    private static IEnumerable<int> LoopFrom(PbiPlace start, IReadOnlyDictionary<int, PbiPlace> byId)
    {
        var path = new List<int>();

        for (var next = start; next is not null; next = ParentOf(next, byId))
        {
            var seen = path.IndexOf(next.AdoId);

            if (seen >= 0)
                return path.Skip(seen);

            path.Add(next.AdoId);
        }

        return [];
    }

    private string Decide(PbiPlace pbi, string current, Outcome<string> desired)
    {
        var from = Rebase(current);

        if (!desired.Ok)
            return Skip(from, desired.Problem.Detail);

        var target = desired.Value;
        var note = BacklogTree.Check(BacklogTree.PbiNote(target, pbi.AdoId));

        if (!note.Ok)
            return Skip(from, note.Problem.Detail);

        return from == target ? from : PlaceFolderStep(current, from, target);
    }

    private string PlaceFolderStep(string current, string from, string target)
    {
        var isOnDisk = exists(current) || exists(from);

        if (!isOnDisk && exists(target))
        {
            steps.Add(new BacklogMoveStep(MoveKind.Folder, from, target, DatabaseOnly: true));

            return target;
        }

        if (!isOnDisk)
            return Skip(from, "its folder is not on disk (the backlog may not be mounted)");

        if (exists(target) || !targets.Add(target))
            return Skip(from, $"{target} is taken");

        if (FirstPathOverBudget(from, target) is { } tooLong)
        {
            targets.Remove(target);

            return Skip(from, tooLong);
        }

        steps.Add(new BacklogMoveStep(MoveKind.Folder, from, target));

        return target;
    }

    // A folder's files go with it: when one of the stored paths inside would be longer than the tree allows in the new place,
    // the folder stays and the reason names that path.
    private string? FirstPathOverBudget(string from, string target)
    {
        var inside = StoredPaths().Select(Rebase).Where(path => IsAtOrIn(path, from));

        return inside.Select(path => BacklogTree.Check(target + path[from.Length..])).Where(check => !check.Ok).Select(check => $"{check.Problem?.Detail} (after the move)").FirstOrDefault();
    }

    private IEnumerable<string> StoredPaths()
    {
        return data.Pbis.Select(pbi => pbi.VaultPath).Concat(data.Items.Select(item => item.VaultPath)).Concat(data.Attachments.Select(upload => upload.VaultPath)).OfType<string>();
    }

    private void PlaceContents(PbiPlace pbi)
    {
        var places = new PbiPlaces(placedFolders[pbi.AdoId], data.FlowOfExecution);
        var wanted = PlaceItems(pbi.AdoId, places);

        PlaceResults(pbi.AdoId, places.Folder, currentFolders[pbi.AdoId], wanted);
        PlaceAttachments(pbi.AdoId, wanted);
    }

    // Each item's note, where a task's folder follows it. Returns the items with the note path they belong at.
    private Dictionary<string, PlacedItem> PlaceItems(int adoId, PbiPlaces places)
    {
        var wanted = new Dictionary<string, PlacedItem>();

        foreach (var item in data.Items.Where(item => item.PbiId == adoId))
            PlaceItem(item, places, wanted);

        return wanted;
    }

    private void PlaceItem(MoveItem item, PbiPlaces places, Dictionary<string, PlacedItem> wanted)
    {
        var note = places.NoteOf(item);

        if (!note.Ok)
        {
            Skip(item.VaultPath ?? item.Id, note.Problem.Detail);

            return;
        }

        wanted[item.Id] = new PlacedItem(item, note.Value);
        MoveFile(MoveKind.Note, item.VaultPath, note.Value);
    }

    // A run's result from `tasks/<task>/RUN-<n>.md` to `<task folder>/RUN-<n>/result.md`. The old note is looked for where the
    // PBI's old layout had it, and in the task's new folder, where a task moved before its results were converted took it.
    private void PlaceResults(int adoId, string placedFolder, string currentFolder, IReadOnlyDictionary<string, PlacedItem> wanted)
    {
        foreach (var result in data.Results.Where(result => result.PbiId == adoId))
        {
            var task = result.TaskId is not null && wanted.TryGetValue(result.TaskId, out var found) && PbiPlaces.IsTask(found.Item) ? found : null;
            var taskFolder = task is null ? null : BacklogTree.TaskFolder(task.Note);
            var target = taskFolder is null ? BacklogTree.OrphanResultNote(placedFolder, result.RunId, result.Id) : BacklogTree.ResultNote(taskFolder, result.RunId, result.Id);

            MoveFile(MoveKind.Result, LegacyBacklogPaths.ResultNote(currentFolder, taskFolder is null ? null : result.TaskId, result.Id, result.RunId), target);
            MoveFile(MoveKind.Result, taskFolder is null ? null : $"{taskFolder}/{LegacyBacklogPaths.ResultFileName(result.Id, result.RunId)}", target);
        }
    }

    // A task's own uploads from the work item's attachments/ into the task's folder.
    private void PlaceAttachments(int adoId, IReadOnlyDictionary<string, PlacedItem> wanted)
    {
        foreach (var upload in data.Attachments.Where(upload => IsUploadOfTask(upload, adoId, wanted)))
        {
            MoveFile(MoveKind.Attachment, upload.VaultPath, UploadTarget(upload, BacklogTree.TaskFolder(wanted[upload.ItemId!].Note)));
        }
    }

    // The upload keeps its stored name; one that would not fit in the task's folder gets the name cut to what is left.
    private static string UploadTarget(Attachment upload, string taskFolder)
    {
        var stored = upload.VaultPath!;
        var kept = $"{taskFolder}/{BacklogTree.AttachmentsFolder}/{stored[(stored.LastIndexOf('/') + 1)..]}";

        return BacklogTree.Check(kept).Ok ? kept : BacklogTree.AttachmentFile(taskFolder, upload.Id, upload.FileName);
    }

    private static bool IsUploadOfTask(Attachment upload, int adoId, IReadOnlyDictionary<string, PlacedItem> wanted)
    {
        return upload.PbiId == adoId && upload.ItemId is not null && wanted.TryGetValue(upload.ItemId, out var placed) && PbiPlaces.IsTask(placed.Item);
    }

    // `original` is where the file is on disk now, or was before a folder step; the step starts from where its folder will have
    // put it. A file that is at the target already, with its stored path still naming the source, is a finished move whose
    // stored path is rewritten (a result has no stored path).
    private void MoveFile(MoveKind kind, string? original, string target)
    {
        if (original is null)
            return;

        var from = Rebase(original);

        if (from == target)
            return;

        if (!exists(original) && !exists(from))
        {
            if (exists(target) && kind != MoveKind.Result)
                steps.Add(new BacklogMoveStep(kind, from, target, DatabaseOnly: true));

            return;
        }

        var path = BacklogTree.Check(target);

        if (!path.Ok)
        {
            Skip(original, path.Problem.Detail);

            return;
        }

        if (exists(target) || !targets.Add(target))
        {
            Skip(original, $"{target} is taken");

            return;
        }

        steps.Add(new BacklogMoveStep(kind, from, target));
    }

    // The path after the folder steps so far: a folder moved to a new place takes everything in it along.
    private string Rebase(string path)
    {
        return steps.Where(step => step.Kind == MoveKind.Folder).Aggregate(path, (moved, step) => IsAtOrIn(moved, step.From) ? step.To + moved[step.From.Length..] : moved);
    }

    private static bool IsAtOrIn(string path, string folder) => path == folder || path.StartsWith($"{folder}/", StringComparison.Ordinal);

    private string Skip(string path, string reason)
    {
        skipped.Add(new BacklogMoveSkip(path, reason));

        return path;
    }
}
