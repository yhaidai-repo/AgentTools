namespace PowerLoom.Infrastructure.Vaults;

// Where a path really leads once every link on the way is followed; the parts that don't exist yet are kept as spelled.
public static class PhysicalPath
{
    // Linux's limit for one lookup. Counted over the whole lookup: a depth limit alone lets links that name several other
    // links multiply the work.
    private const int MaxLinks = 40;

    // Null for a dangling link or more links than the limit (a circle among them): where a write through those ends up can't be checked.
    public static string? Of(string fullPath)
    {
        var anchor = Path.GetPathRoot(fullPath)!;
        var linksLeft = MaxLinks;

        return Walk(anchor, fullPath[anchor.Length..], ref linksLeft);
    }

    private static string? Walk(string start, string path, ref int linksLeft)
    {
        var segments = path.Split([Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar], StringSplitOptions.RemoveEmptyEntries);
        string? current = start;

        for (var index = 0; index < segments.Length && current is not null; index++)
        {
            current = Step(current, segments[index], ref linksLeft);
        }

        return current;
    }

    private static string? Step(string current, string segment, ref int linksLeft) => segment switch
    {
        "." => current,
        ".." => Path.GetDirectoryName(current) ?? current,
        _ => Follow(Path.Combine(current, segment), ref linksLeft),
    };

    private static string? Follow(string path, ref int linksLeft)
    {
        var target = new FileInfo(path).LinkTarget;

        if (target is null)
        {
            return path;
        }

        if (linksLeft == 0)
        {
            return null;
        }

        linksLeft--;

        var resolved = Resolve(Path.GetDirectoryName(path)!, target, ref linksLeft);

        return resolved is not null && Path.Exists(resolved) ? resolved : null;
    }

    private static string? Resolve(string folder, string target, ref int linksLeft)
    {
        // Windows collapses `..` in a link's target by its spelling; Linux applies it after following the links before it.
        var spelled = OperatingSystem.IsWindows() ? Path.GetFullPath(target, folder) : target;
        var anchor = Path.GetPathRoot(spelled) ?? "";

        return Walk(anchor.Length > 0 ? anchor : folder, spelled[anchor.Length..], ref linksLeft);
    }
}
