using Microsoft.Extensions.Options;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.ImportSources;
using PowerLoom.Features.ImportSources.Sources;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Cleanup.Cleaners;

// The import inbox's `failed/` folders of the vault (its root and every source's sub folder): a set-aside file with
// its .reason.txt goes once it is older than the buffer; the `pbi_import` rows keep the history.
public sealed class FailedImportsCleaner(PowerLoomDbContext db, IOptions<ImportOptions> options) : IArtefactCleaner, IStorageArea
{
    public const string StoreName = "failed-imports";
    private const string NoInboxRoot = "Import:InboxRoot is not set";

    public string Store => StoreName;

    private bool HasInboxRoot => !string.IsNullOrWhiteSpace(options.Value.InboxRoot);

    public async Task<CleanerResult> CleanAsync(CleanupContext context, CancellationToken cancellation)
    {
        var cutoff = context.CutoffOf(context.Settings.FailedImportDays);

        if (cutoff is null)
            return CleanerResult.Off;

        if (!HasInboxRoot)
            return CleanerResult.Skipped(NoInboxRoot);

        var root = await InboxFolderAsync(context.Vault, cancellation);
        var actions = FailedFolders(root).SelectMany(folder => Clean(root, folder, cutoff.Value, context.DryRun)).ToList();

        return new CleanerResult(actions);
    }

    public async Task<AreaSize> MeasureAsync(string vault, CancellationToken cancellation)
    {
        if (!HasInboxRoot)
            return AreaSize.Unknown(NoInboxRoot);

        var root = await InboxFolderAsync(vault, cancellation);

        return new AreaSize(FailedFolders(root).Sum(StaleFiles.SizeOf));
    }

    private Task<string> InboxFolderAsync(string vault, CancellationToken cancellation) =>
        InboxFolders.FolderAsync(db, options.Value.InboxRoot, vault, "", cancellation);

    // `failed/` at the root (legacy generic imports) and in each source's folder (outlook, meetings).
    private static IEnumerable<string> FailedFolders(string root)
    {
        if (!Directory.Exists(root))
            return [];

        var sources = Directory.EnumerateDirectories(root).Where(folder => Path.GetFileName(folder) != InboxFolders.FailedFolder);

        return new[] { root }.Concat(sources).Select(folder => Path.Combine(folder, InboxFolders.FailedFolder)).Where(Directory.Exists);
    }

    private static IEnumerable<CleanupAction> Clean(string root, string folder, DateTimeOffset cutoff, bool dryRun) =>
        StaleFiles.Under(folder, cutoff).Select(file => StaleFiles.Remove(StoreName, StaleFiles.RelativeTo(root, file), file, dryRun)).ToList();
}
