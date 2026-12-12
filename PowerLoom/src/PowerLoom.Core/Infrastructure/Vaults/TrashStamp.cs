namespace PowerLoom.Infrastructure.Vaults;

// A move keeps the file's last write time, so a note edited long ago would be purged the day it is trashed: the trash
// buffer counts from the move.
public static class TrashStamp
{
    public static void Touch(string path)
    {
        var now = DateTime.UtcNow;

        if (Directory.Exists(path))
        {
            StampFolder(path, now);

            return;
        }

        File.SetLastWriteTimeUtc(path, now);
    }

    private static void StampFolder(string folder, DateTime at)
    {
        foreach (var file in Directory.EnumerateFiles(folder, "*", SearchOption.AllDirectories))
        {
            File.SetLastWriteTimeUtc(file, at);
        }
    }
}
