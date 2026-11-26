using System.IO.Enumeration;

namespace PowerLoom.Infrastructure.Vaults;

// Everything under a folder without going through folder links: .NET's own recursive listing follows them (it would read,
// and a cleanup delete, files outside the folder), and its recursive delete fails on a Windows junction.
public static class FolderTree
{
    private static readonly EnumerationOptions Everything = new() { RecurseSubdirectories = true, AttributesToSkip = 0, IgnoreInaccessible = false };

    // Files and file links; none when the folder is missing.
    public static IEnumerable<string> Files(string folder) => Entries(folder, (ref FileSystemEntry entry) => !entry.IsDirectory);

    // The files that may be read: a file link only when it stays inside the folder.
    public static IEnumerable<string> ReadableFiles(string folder) =>
        Entries(folder, (ref FileSystemEntry entry) => !entry.IsDirectory && (!IsLink(ref entry) || StaysInside(folder, entry.ToFullPath())));

    // Real folders only, not links to folders.
    public static IEnumerable<string> Folders(string folder) => Entries(folder, (ref FileSystemEntry entry) => entry.IsDirectory && !IsLink(ref entry));

    // The links to folders, which Files and Folders leave out.
    public static IEnumerable<string> FolderLinks(string folder) => Entries(folder, (ref FileSystemEntry entry) => entry.IsDirectory && IsLink(ref entry));

    public static bool IsLink(string path) => new FileInfo(path).LinkTarget is not null;

    // Removes a folder with its content; a link, the folder itself or one inside, goes without its target's content.
    public static void Delete(string folder)
    {
        if (IsLink(folder))
        {
            Directory.Delete(folder);

            return;
        }

        foreach (var link in FolderLinks(folder).ToList())
        {
            Directory.Delete(link);
        }

        Directory.Delete(folder, recursive: true);
    }

    private static bool StaysInside(string folder, string path) => ContainedPath.Find(folder, Path.GetRelativePath(folder, path)).Ok;

    private static IEnumerable<string> Entries(string folder, FileSystemEnumerable<string>.FindPredicate include)
    {
        if (!Directory.Exists(folder))
        {
            return [];
        }

        return new FileSystemEnumerable<string>(folder, (ref FileSystemEntry entry) => entry.ToFullPath(), Everything)
        {
            ShouldIncludePredicate = include,
            ShouldRecursePredicate = (ref FileSystemEntry entry) => !IsLink(ref entry),
        };
    }

    // Cloud placeholders are reparse points too, but not links: only a link has a target.
    private static bool IsLink(ref FileSystemEntry entry) => entry.Attributes.HasFlag(FileAttributes.ReparsePoint) && IsLink(entry.ToFullPath());
}
