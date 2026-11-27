using PowerLoom.Contracts;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Vaults.Trash;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Features.Cleanup.Cleaners;

// The two `.trash/` folders of a vault: the docs vault's (the vault review's removals) and its backlog's (closed PBI
// folders). A trashed file older than the buffer goes for good.
public sealed class TrashCleaner(VaultRoots roots, BacklogFiles backlog) : IArtefactCleaner, IStorageArea
{
    public const string StoreName = "trash";

    public string Store => StoreName;

    public Task<CleanerResult> CleanAsync(CleanupContext context, CancellationToken cancellation)
    {
        var cutoff = context.CutoffOf(context.Settings.TrashDays);

        if (cutoff is null)
            return Task.FromResult(CleanerResult.Off);

        var actions = TrashFolders(context.Vault).SelectMany(trash => Clean(trash.Label, trash.Folder, cutoff.Value, context.DryRun)).ToList();

        return Task.FromResult(new CleanerResult(actions));
    }

    public Task<AreaSize> MeasureAsync(string vault, CancellationToken cancellation)
    {
        var sizes = TrashFolders(vault).Select(trash => MeasureFolder(trash.Label, trash.Folder)).ToList();
        var refusals = sizes.Select(size => size.Note).OfType<string>().ToList();
        var note = refusals.Count == 0 ? null : string.Join("; ", refusals);

        return Task.FromResult(new AreaSize(sizes.Sum(size => size.Bytes), note));
    }

    private IReadOnlyList<(string Label, Outcome<string> Folder)> TrashFolders(string vault) =>
    [
        ("vault", ContainedPath.Find(roots.RootOf(vault), TrashFolder.FolderName)),
        ("backlog", backlog.Find(vault, BacklogFiles.TrashFolderName)),
    ];

    private static AreaSize MeasureFolder(string label, Outcome<string> trash) =>
        trash.Ok ? new AreaSize(StaleFiles.SizeOf(trash.Value)) : AreaSize.Unknown($"{label}/.trash: {trash.Problem.Detail}");

    private static IEnumerable<CleanupAction> Clean(string label, Outcome<string> trash, DateTimeOffset cutoff, bool dryRun)
    {
        if (!trash.Ok)
        {
            return [CleanupAction.Failed(StoreName, $"{label}/.trash", 0, trash.Problem.Detail)];
        }

        var root = trash.Value;
        var actions = StaleFiles.Under(root, cutoff).Select(file => StaleFiles.Remove(StoreName, $"{label}/.trash/{StaleFiles.RelativeTo(root, file)}", file, dryRun)).ToList();

        if (!dryRun)
            StaleFiles.RemoveEmptyFolders(root);

        return actions;
    }
}
