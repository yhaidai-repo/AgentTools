using System.Text.RegularExpressions;

namespace PowerLoom.Features.Docs.TestCases;

// Where a vault keeps a repo's test cases: `test-cases/<folder>/<feature>.md`. The folder is the repo's test-case folder key from the
// catalogue, or the repo's name when it has none (user decision 2026-12-03), so a renamed repo keeps its cases. Files starting with `_` or `.`
// are not notes: `_ids` is the lock every writer of the repo's notes takes first, so ids stay distinct across its features.
public static partial class TestCasePaths
{
    public const string Folder = "test-cases";

    private const string IdsLock = "_ids";

    public static string KeyOf(string repo, string? configuredKey) => string.IsNullOrWhiteSpace(configuredKey) ? repo : configuredKey;

    public static string FolderOf(string key) => $"{Folder}/{Unsafe().Replace(key, "-")}";

    public static string NoteOf(string key, string feature) => $"{FolderOf(key)}/{feature}.md";

    public static string IdsLockOf(string key) => $"{FolderOf(key)}/{IdsLock}";

    public static bool IsNote(string fileName) => fileName.EndsWith(".md", StringComparison.OrdinalIgnoreCase) && !fileName.StartsWith('_') && !fileName.StartsWith('.');

    public static string FeatureOf(string path) => Path.GetFileNameWithoutExtension(path);

    [GeneratedRegex("[^A-Za-z0-9._-]+")]
    private static partial Regex Unsafe();
}
