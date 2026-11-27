namespace DevSecrets.DevHub.Checkouts;

// Where a folder really is: every junction and symlink on the way resolved, so a link can't lead past a limit.
public static class RealPath
{
    private const int MaxLinkDepth = 40;

    private static readonly char[] Separators = [Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar];

    public static string Of(string path) => Resolve(Path.GetFullPath(path), 0);

    public static bool IsInside(string path, string root)
    {
        var prefix = Path.EndsInDirectorySeparator(root) ? root : root + Path.DirectorySeparatorChar;

        return path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase);
    }

    private static string Resolve(string fullPath, int depth)
    {
        if (depth > MaxLinkDepth)
            throw new IOException($"Too many links in {fullPath}.");

        var root = Path.GetPathRoot(fullPath)!;
        var parts = fullPath[root.Length..].Split(Separators, StringSplitOptions.RemoveEmptyEntries);

        return Path.TrimEndingDirectorySeparator(parts.Aggregate(root, (current, part) => Follow(Path.Combine(current, part), depth)));
    }

    private static string Follow(string path, int depth)
    {
        var target = Directory.Exists(path) ? Directory.ResolveLinkTarget(path, returnFinalTarget: true) : null;

        return target is null ? path : Resolve(target.FullName, depth + 1);
    }
}
