namespace DevSecrets.DevHub.Models;

// What a checkout copy took and what it did not. Paths are relative to the checkout.
public sealed class CopyReport
{
    private const int ShownPaths = 20;

    public int Files { get; set; }

    public long Bytes { get; set; }

    // The limit that ended the copy early, or null.
    public string? CappedBy { get; set; }

    // Folder name to how many were left out.
    public SortedDictionary<string, int> LeftOutFolders { get; } = new(StringComparer.OrdinalIgnoreCase);

    public List<string> Links { get; } = [];

    // Files another program held open, or that may not be read.
    public List<string> Unreadable { get; } = [];

    public string Taken => $"{Files} files, {Bytes / (1024 * 1024)} MB";

    public IEnumerable<string> Skipped()
    {
        if (LeftOutFolders.Count > 0)
            yield return $"Build outputs, dependencies and nested repositories left out of the copy: {string.Join(", ", LeftOutFolders.Select(folder => $"{folder.Key} x{folder.Value}"))}";

        if (Links.Count > 0)
            yield return $"Links left out of the copy: {Shown(Links)}";

        if (Unreadable.Count > 0)
            yield return $"Files that could not be read (locked or denied), missing in the copy: {Shown(Unreadable)}";
    }

    private static string Shown(List<string> paths) =>
        paths.Count > ShownPaths ? $"{string.Join(", ", paths.Take(ShownPaths))} and {paths.Count - ShownPaths} more" : string.Join(", ", paths);
}
