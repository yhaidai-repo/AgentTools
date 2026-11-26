using PowerLoom.Contracts;

namespace PowerLoom.Infrastructure.Vaults;

// A path that stays inside a folder on disk as well as by its spelling: a link (symlink or junction) can't widen what a
// vault gives access to. The C# side of packages/vault's scopedFilePath.
public static class ContainedPath
{
    // The path as spelled, not resolved: removing a link that stays inside removes the link, not its target.
    public static Outcome<string> Find(string root, string relativePath)
    {
        var folder = Path.GetFullPath(root);
        var target = Path.GetFullPath(relativePath, folder);

        if (!IsBelow(folder, target) || !StaysBelow(folder, target))
        {
            return Outcome<string>.Failure(Problem.Invalid($"refused to access outside the folder: {relativePath}"));
        }

        return Outcome<string>.Success(target);
    }

    // For paths the code builds itself: a refusal means a link is in the way.
    public static string Of(string root, string relativePath)
    {
        var found = Find(root, relativePath);

        return found.Ok ? found.Value : throw new UnauthorizedAccessException(found.Problem.Detail);
    }

    // Asked again right before an access, when folders were made since the path was first checked.
    public static void RequireContained(string root, string relativePath) => Of(root, relativePath);

    // Resolves the nearest existing ancestor too: new files and folders must not gain access through a link.
    private static bool StaysBelow(string folder, string target)
    {
        var physicalFolder = PhysicalPath.Of(folder);
        var physicalTarget = PhysicalPath.Of(target);

        return physicalFolder is not null && physicalTarget is not null && IsBelow(physicalFolder, physicalTarget);
    }

    // The folder itself is not below itself.
    private static bool IsBelow(string folder, string target)
    {
        var child = Path.GetRelativePath(folder, target);
        var climbs = child == ".." || child.StartsWith($"..{Path.DirectorySeparatorChar}", StringComparison.Ordinal);

        return child != "." && !climbs && !Path.IsPathRooted(child);
    }
}
