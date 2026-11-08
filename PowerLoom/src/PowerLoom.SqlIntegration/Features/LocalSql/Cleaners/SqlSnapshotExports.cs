using System.Globalization;
using System.Text.Json;
using PowerLoom.SqlIntegration.Features.LocalSql.Models;

namespace PowerLoom.SqlIntegration.Features.LocalSql.Cleaners;

// Where the snapshot export writes inside a vault: `.sql-snapshots/<name>/<UTC stamp>/` per export, and
// `.sql-snapshots/<name>/latest.json` naming the newest. Only a folder whose name is a stamp counts as an export; links
// and everything else are left alone.
public static class SqlSnapshotExports
{
    public const string RootFolder = ".sql-snapshots";
    public const string PointerFile = "latest.json";
    private const string StampFormat = "yyyyMMdd'T'HHmmss'Z'";

    public static IReadOnlyList<string> NameFolders(string root)
    {
        if (!Directory.Exists(root))
            return [];

        return Directory.EnumerateDirectories(root).Where(IsPlainFolder).Order(StringComparer.Ordinal).ToList();
    }

    // Newest first.
    public static IReadOnlyList<SnapshotExport> ExportsOf(string nameFolder) =>
        Directory.EnumerateDirectories(nameFolder).Where(IsPlainFolder).Select(folder => ExportOf(nameFolder, folder)).OfType<SnapshotExport>().OrderByDescending(export => export.At).ToList();

    // The stamp `latest.json` points at (the last segment of its `folder`); null when the file is missing or unreadable.
    public static string? PointedStamp(string nameFolder)
    {
        try
        {
            return StampOf(File.ReadAllText(Path.Combine(nameFolder, PointerFile)));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    private static string? StampOf(string pointer)
    {
        using var document = JsonDocument.Parse(pointer);

        if (document.RootElement.ValueKind != JsonValueKind.Object || !document.RootElement.TryGetProperty("folder", out var folder))
            return null;

        return folder.ValueKind == JsonValueKind.String ? folder.GetString()?.Replace('\\', '/').TrimEnd('/').Split('/').Last() : null;
    }

    private static SnapshotExport? ExportOf(string nameFolder, string folder)
    {
        var stamp = Path.GetFileName(folder);
        var isStamp = DateTime.TryParseExact(stamp, StampFormat, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var at);

        return isStamp ? new SnapshotExport(Path.GetFileName(nameFolder), stamp, folder, new DateTimeOffset(at, TimeSpan.Zero)) : null;
    }

    private static bool IsPlainFolder(string folder) => !File.GetAttributes(folder).HasFlag(FileAttributes.ReparsePoint);
}
