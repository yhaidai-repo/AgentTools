using PowerLoom.Contracts;
using PowerLoom.Features.Vaults.Trash;
using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Features.Vaults.Notes;

// What a note path must be before the runner may change it: inside the vault (no `..`, no drive, not absolute), in a folder (the
// root files and every dot file or folder are the vault's own: its rules, `.mcp.json`, `.obsidian`, `.usage`, the trash and lock files),
// a text the vault's notes and the SQL snapshots are made of, a plain name for every file system, and with no link on the way,
// because a link inside the vault could lead out of it. Names compare without case.
public sealed class VaultNoteGuard(VaultRoots roots)
{
    // The one dot folder the runner writes into: the SQL snapshot exports.
    private const string SnapshotFolder = ".sql-snapshots";

    private static readonly string[] Extensions = [".md", ".sql", ".json"];

    public Outcome<string> Check(string vault, string path)
    {
        var parsed = IsAbsolute(path) ? Outcome<string>.Failure(Problem.Invalid($"not a path inside the vault: {path}")) : VaultPath.Parse(path);

        if (!parsed.Ok)
            return parsed;

        var refusal = Refusal(parsed.Value);

        if (refusal is not null)
            return Outcome<string>.Failure(Problem.Invalid($"{parsed.Value} {refusal}"));

        return HasLinkOnTheWay(roots.RootOf(vault), parsed.Value) ? Outcome<string>.Failure(Problem.Invalid($"{parsed.Value} goes through a link; a note path may not.")) : parsed;
    }

    public static bool IsInTrash(string path) => string.Equals(path.Split('/')[0], TrashFolder.FolderName, StringComparison.OrdinalIgnoreCase);

    private static string? Refusal(string path)
    {
        var segments = path.Split('/');

        if (IsInTrash(path))
            return "is in the trash: use the trash endpoints.";

        if (segments.Length == 1)
            return "is a root file of the vault: those are the vault's own.";

        if (segments.Any(segment => IsHidden(segment, segments[0])))
            return "goes through a dot file or folder: those are the vault's own.";

        if (segments.Any(IsNotPlainName))
            return "has a name the file system may not take.";

        return Extensions.Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase) ? null : $"is not a {string.Join(", ", Extensions)} file.";
    }

    private static bool IsHidden(string segment, string first) =>
        segment.StartsWith('.') && !(segment == first && string.Equals(segment, SnapshotFolder, StringComparison.OrdinalIgnoreCase));

    private static bool IsNotPlainName(string segment) => segment.Any(character => character == ':' || char.IsControl(character)) || segment.EndsWith('.') || segment.EndsWith(' ');

    private static bool IsAbsolute(string path) => path.StartsWith('/') || path.StartsWith('\\');

    private static bool HasLinkOnTheWay(string root, string relative)
    {
        var current = root;

        foreach (var segment in relative.Split('/'))
        {
            current = Path.Combine(current, segment);

            if (IsLink(current))
                return true;
        }

        return false;
    }

    private static bool IsLink(string path)
    {
        FileSystemInfo info = Directory.Exists(path) ? new DirectoryInfo(path) : new FileInfo(path);

        return info.LinkTarget is not null || (info.Exists && info.Attributes.HasFlag(FileAttributes.ReparsePoint));
    }
}
