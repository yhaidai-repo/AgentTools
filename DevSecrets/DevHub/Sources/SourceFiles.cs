namespace DevSecrets.DevHub.Sources;

public static class SourceFiles
{
    private static readonly EnumerationOptions IncludeHidden = new() { AttributesToSkip = 0, IgnoreInaccessible = false };

    // Git's object files are read-only, which Directory.Delete refuses on Windows. A junction or symlink is removed itself:
    // what it points to (outside the tree) is never entered.
    public static void DeleteTree(string path)
    {
        var info = new FileInfo(path);

        if (info.Exists || IsReparsePoint(path))
        {
            DeleteEntry(path);

            return;
        }

        if (Directory.Exists(path))
            DeleteDirectory(path);
    }

    private static void DeleteDirectory(string path)
    {
        foreach (var child in Directory.EnumerateFileSystemEntries(path, "*", IncludeHidden).ToList())
            DeleteEntry(child);

        File.SetAttributes(path, FileAttributes.Normal);
        Directory.Delete(path, recursive: false);
    }

    private static void DeleteEntry(string path)
    {
        if (IsReparsePoint(path))
        {
            DeleteLink(path);

            return;
        }

        if (Directory.Exists(path))
        {
            DeleteDirectory(path);

            return;
        }

        File.SetAttributes(path, FileAttributes.Normal);
        File.Delete(path);
    }

    private static void DeleteLink(string path)
    {
        if (Directory.Exists(path))
        {
            Directory.Delete(path, recursive: false);

            return;
        }

        File.Delete(path);
    }

    private static bool IsReparsePoint(string path)
    {
        try
        {
            return File.GetAttributes(path).HasFlag(FileAttributes.ReparsePoint);
        }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException)
        {
            return false;
        }
    }
}
