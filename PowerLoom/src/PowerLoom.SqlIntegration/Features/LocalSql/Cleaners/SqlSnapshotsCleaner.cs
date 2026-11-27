using PowerLoom.Contracts;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.SqlIntegration.Features.LocalSql.Models;

namespace PowerLoom.SqlIntegration.Features.LocalSql.Cleaners;

// Export folders `.sql-snapshots/<name>/<UTC stamp>/` of the vault's folder past the buffer, by the stamp in the folder's
// name. The newest export of every name stays, and so does the one `latest.json` names. The folders are deleted for
// good, not moved to the trash.
public sealed class SqlSnapshotsCleaner(VaultRoots roots) : IArtefactCleaner, IStorageArea
{
    public const string StoreName = "sql-snapshots";

    public string Store => StoreName;

    public Task<CleanerResult> CleanAsync(CleanupContext context, CancellationToken cancellation)
    {
        var cutoff = context.CutoffOf(context.Settings.SqlSnapshotDays);

        if (cutoff is null)
            return Task.FromResult(CleanerResult.Off);

        var root = SnapshotsOf(context.Vault);
        var actions = root.Ok ? CleanRoot(context, root.Value, cutoff.Value) : [CleanupAction.Failed(StoreName, SqlSnapshotExports.RootFolder, 0, root.Problem.Detail)];

        return Task.FromResult(new CleanerResult(actions));
    }

    public Task<AreaSize> MeasureAsync(string vault, CancellationToken cancellation)
    {
        var root = SnapshotsOf(vault);
        var size = root.Ok ? new AreaSize(StaleFiles.SizeOf(root.Value)) : AreaSize.Unknown($"{SqlSnapshotExports.RootFolder}: {root.Problem.Detail}");

        return Task.FromResult(size);
    }

    private Outcome<string> SnapshotsOf(string vault) => ContainedPath.Find(roots.RootOf(vault), SqlSnapshotExports.RootFolder);

    private static List<CleanupAction> CleanRoot(CleanupContext context, string root, DateTimeOffset cutoff) =>
        SqlSnapshotExports.NameFolders(root).SelectMany(nameFolder => CleanName(context, nameFolder, cutoff)).ToList();

    private static List<CleanupAction> CleanName(CleanupContext context, string nameFolder, DateTimeOffset cutoff)
    {
        var pointed = SqlSnapshotExports.PointedStamp(nameFolder);
        var older = SqlSnapshotExports.ExportsOf(nameFolder).Skip(1);

        return older.Where(export => export.At < cutoff && export.Stamp != pointed).Select(export => Remove(context, export)).ToList();
    }

    private static CleanupAction Remove(CleanupContext context, SnapshotExport export)
    {
        var target = $"{SqlSnapshotExports.RootFolder}/{export.Name}/{export.Stamp}";
        var bytes = StaleFiles.SizeOf(export.Path);

        if (context.DryRun)
            return CleanupAction.Planned(StoreName, target, bytes, export.At);

        try
        {
            Directory.Delete(export.Path, recursive: true);

            return CleanupAction.Removed(StoreName, target, bytes, export.At);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return CleanupAction.Failed(StoreName, target, bytes, error.Message, export.At);
        }
    }
}
