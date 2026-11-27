using System.Text.RegularExpressions;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Sources;

// The commits brought to this PC by POST /repos/import, one folder each below the stack folder: `<repo>-<sha12>/tree` is the
// detached worktree the stack builds from, `<repo>-<sha12>/clone.git` DevHub's own clone behind it.
public sealed partial class ImportedSources(StackFolders folders, LocalRepoBranches repos, ILogger<ImportedSources> logger)
{
    private const int ShortShaLength = 12;

    public string FolderOf(string repoKey, string sha) => Path.Combine(folders.SourcesDir, $"{repoKey}-{sha[..ShortShaLength]}");

    public static string TreeOf(string folder) => Path.Combine(folder, "tree");

    public static string CloneOf(string folder) => Path.Combine(folder, "clone.git");

    public ImportedSource? Find(StackSource source)
    {
        var sha = source.Sha ?? "";
        var checkout = repos.FindCheckout(source.Repo ?? "");

        if (checkout is null || !FullSha().IsMatch(sha))
            return null;

        var tree = TreeOf(FolderOf(checkout.Key, sha));

        var isAtSha = Directory.Exists(tree) && string.Equals(HeadOf(tree), sha, StringComparison.OrdinalIgnoreCase);

        return isAtSha ? new ImportedSource(checkout.Key, sha, tree) : null;
    }

    // A linked worktree's .git is a file "gitdir: <clone>/worktrees/<name>"; a detached HEAD there holds the commit id.
    private static string? HeadOf(string tree)
    {
        try
        {
            var pointer = File.ReadAllText(Path.Combine(tree, ".git")).Trim();

            if (!pointer.StartsWith("gitdir:", StringComparison.Ordinal))
                return null;

            var gitDir = Path.GetFullPath(pointer["gitdir:".Length..].Trim(), tree);

            return File.ReadAllText(Path.Combine(gitDir, "HEAD")).Trim();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    // After a stop: the sources go only when the stop succeeded and no stack is left running on them.
    public bool PurgeAfterStop(int stopExitCode, bool stackStillRunning)
    {
        if (stopExitCode != 0 || stackStillRunning)
        {
            logger.LogWarning("Imported sources kept: the stop ended with {ExitCode} and a stack running is {Running}", stopExitCode, stackStillRunning);

            return false;
        }

        return TryPurge();
    }

    // Everything imported: called when a stack ends. A folder that can't be removed now (a locked file) is left for a later import's PurgeStale.
    public bool TryPurge() => TryRemove(folders.SourcesDir);

    // Imports a start never used. The age keeps the other repos' imports of a start that is still being prepared;
    // `inUse` are the folders the running stack builds from.
    public void PurgeStale(TimeSpan maxAge, DateTimeOffset now, IReadOnlyCollection<string>? inUse = null)
    {
        if (!Directory.Exists(folders.SourcesDir))
            return;

        var stale = Directory.EnumerateDirectories(folders.SourcesDir)
            .Where(folder => IsImport(folder) && inUse?.Contains(folder) != true && now - Directory.GetCreationTimeUtc(folder) > maxAge);

        foreach (var folder in stale)
            TryRemove(folder);
    }

    private bool IsImport(string folder) => Path.GetFileName(folder) != Path.GetFileName(folders.NoHooksDir);

    // An earlier import of the same commit is replaced; the sibling imports of the same start are kept.
    public bool TryRemove(string path)
    {
        try
        {
            SourceFiles.DeleteTree(path);

            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            logger.LogWarning(e, "Could not remove {Path}; the next import cleans it", path);

            return false;
        }
    }

    // The sha becomes part of a folder name: nothing but hex.
    [GeneratedRegex(@"^[0-9a-f]{40}$", RegexOptions.IgnoreCase)]
    private static partial Regex FullSha();
}
