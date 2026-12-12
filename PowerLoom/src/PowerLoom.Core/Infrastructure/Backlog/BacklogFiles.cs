using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Infrastructure.Backlog;

// Files of a vault's rendered backlog (powerloom-backlog/<vault>/…); writes are atomic, like VaultFiles, and a note is
// rewritten only when its content changes.
public sealed class BacklogFiles(IOptions<BacklogOptions> options, BacklogRootGuard guard)
{
    public const string TrashFolderName = ".trash";

    public async Task<string?> ReadTextAsync(string vault, string relativePath, CancellationToken cancellation)
    {
        var file = FileOf(vault, relativePath);

        if (!File.Exists(file))
            return null;

        return await File.ReadAllTextAsync(file, cancellation);
    }

    public async Task WriteTextAsync(string vault, string relativePath, string text, CancellationToken cancellation)
    {
        var file = FileOf(vault, relativePath);
        var temp = $"{file}.{Guid.NewGuid():N}.tmp";

        await RequireMountedAsync(vault, cancellation);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        RequireContained(vault, relativePath);
        await File.WriteAllTextAsync(temp, text, cancellation);
        File.Move(temp, file, overwrite: true);
    }

    // Renders the note with its existing `## Notes` section (the only human-owned part); true when the file changed.
    public async Task<bool> WriteNoteAsync(string vault, string relativePath, Func<string, string> render, CancellationToken cancellation)
    {
        var existing = await ReadTextAsync(vault, relativePath, cancellation);
        var content = render(NotesSection.Of(existing));

        if (content == existing)
            return false;

        await WriteTextAsync(vault, relativePath, content, cancellation);

        return true;
    }

    // Uploaded files never change once written, so an existing file is left alone.
    public async Task<bool> WriteOnceAsync(string vault, string relativePath, byte[] bytes, CancellationToken cancellation)
    {
        var file = FileOf(vault, relativePath);

        if (File.Exists(file))
            return false;

        await RequireMountedAsync(vault, cancellation);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        RequireContained(vault, relativePath);
        await File.WriteAllBytesAsync(file, bytes, cancellation);

        return true;
    }

    // Creates the file with the default content when missing; never overwrites a user-edited file.
    public async Task<string> ReadOrCreateAsync(string vault, string relativePath, string defaultContent, CancellationToken cancellation)
    {
        var existing = await ReadTextAsync(vault, relativePath, cancellation);

        if (existing is not null)
            return existing;

        await WriteTextAsync(vault, relativePath, defaultContent, cancellation);

        return defaultContent;
    }

    // A note whose item the user deleted; a file that is already gone is fine.
    public void Remove(string vault, string relativePath) => File.Delete(FileOf(vault, relativePath));

    // Whether the vault's backlog folder is there and holds anything: a missing or empty one may be a mount that is not there.
    public bool HasContent(string vault)
    {
        var root = Path.Combine(options.Value.Root, vault);

        return Directory.Exists(root) && Directory.EnumerateFileSystemEntries(root).Any();
    }

    // A deleted PBI's folder with its notes and attachments, except what `keep` names (files or folders, relative to the
    // backlog): the notes of work items that are still in PowerLoom (a child re-parented but not moved yet). The folders
    // that are left empty go too; the vault's backlog root itself is never removed.
    public void RemoveFolderExcept(string vault, string relativePath, IReadOnlyCollection<string> keep)
    {
        if (relativePath.Trim('/', '\\', '.').Length == 0)
            throw new InvalidOperationException("refusing to remove the backlog root");

        var folder = FileOf(vault, relativePath);

        if (!Directory.Exists(folder))
            return;

        // A link goes as a link: nothing is deleted from where it leads.
        if (FolderTree.IsLink(folder))
        {
            Directory.Delete(folder);

            return;
        }

        DeleteUnkept(vault, folder, keep);
        DeleteEmptyFolders(folder);
    }

    public bool Exists(string vault, string relativePath) => File.Exists(FileOf(vault, relativePath)) || Directory.Exists(FileOf(vault, relativePath));

    // Moves a file or folder to another place in the backlog, bytes untouched. Nothing is replaced and no file is deleted:
    // a target that is taken, or inside the source, leaves both as they were. A folder the move leaves empty goes (below the
    // top-level folder), so an empty old folder never blocks the move of its name.
    public MoveResult Move(string vault, string from, string to)
    {
        var source = FileOf(vault, from);
        var target = FileOf(vault, to);
        var isFolder = Directory.Exists(source);

        if (!isFolder && !File.Exists(source))
            return Exists(vault, to) ? MoveResult.AlreadyThere : MoveResult.SourceMissing;

        if (Exists(vault, to) || IsInside(target, source))
            return MoveResult.TargetTaken;

        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        RequireContained(vault, to);
        MoveEntry(source, target, isFolder);
        PruneEmptyFolders(vault, from);

        return MoveResult.Moved;
    }

    // Where a backlog file or folder is on disk (the cleanup measures and moves it there).
    public string PathOf(string vault, string relativePath) => FileOf(vault, relativePath);

    // The same, with a refusal as a result: for a caller that goes on with its other paths.
    public Outcome<string> Find(string vault, string relativePath) => ContainedPath.Find(RootOf(vault), VaultPath.Trusted(relativePath));

    public string RootOf(string vault) => Path.Combine(options.Value.Root, vault);

    // Moves a file or folder into the backlog's `.trash/` under the same relative path; a stale copy there is replaced.
    public void MoveToTrash(string vault, string relativePath)
    {
        var source = FileOf(vault, relativePath);
        var trashed = $"{TrashFolderName}/{VaultPath.Trusted(relativePath)}";
        var target = FileOf(vault, trashed);

        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        RequireContained(vault, trashed);
        ReplaceInTrash(source, target);
        TrashStamp.Touch(target);
    }

    // The one place every write passes, so no writer creates the vault's backlog folder when it may be an unmounted one. A
    // folder that is there is the renders' and the chat opener's to judge (BacklogRootCheck: an empty one may be a mount that is
    // not there); one that is not there is only created for a vault with no notes recorded.
    private async Task RequireMountedAsync(string vault, CancellationToken cancellation)
    {
        if (Directory.Exists(Path.Combine(options.Value.Root, vault)))
            return;

        var usable = await guard.CheckAsync(vault, cancellation);

        if (!usable.Ok)
            throw new BacklogNotMountedException(usable.Problem.Detail);
    }

    private static void MoveEntry(string source, string target, bool isFolder)
    {
        if (isFolder)
        {
            Directory.Move(source, target);

            return;
        }

        File.Move(source, target);
    }

    private void DeleteUnkept(string vault, string folder, IReadOnlyCollection<string> keep)
    {
        var root = Path.GetFullPath(Path.Combine(options.Value.Root, vault));
        var files = FolderTree.Files(folder).ToList();
        var links = FolderTree.FolderLinks(folder).ToList();

        foreach (var file in files.Where(file => !IsKept(root, file, keep)))
        {
            File.Delete(file);
        }

        foreach (var link in links.Where(link => !IsKept(root, link, keep)))
        {
            Directory.Delete(link);
        }
    }

    private static bool IsKept(string root, string entry, IReadOnlyCollection<string> keep)
    {
        var path = Path.GetRelativePath(root, entry).Replace('\\', '/');

        return keep.Any(kept => path == kept || path.StartsWith($"{kept}/", StringComparison.Ordinal));
    }

    private static void DeleteEmptyFolders(string folder)
    {
        var folders = FolderTree.Folders(folder).OrderByDescending(path => path.Length).Append(folder).ToList();

        foreach (var empty in folders.Where(path => !Directory.EnumerateFileSystemEntries(path).Any()))
            Directory.Delete(empty);
    }

    private void PruneEmptyFolders(string vault, string movedFrom)
    {
        var top = Path.GetFullPath(Path.Combine(options.Value.Root, vault, movedFrom.Split('/')[0]));
        var folder = Path.GetDirectoryName(Path.GetFullPath(FileOf(vault, movedFrom)));

        while (folder is not null && IsInside(folder, top) && !Directory.EnumerateFileSystemEntries(folder).Any())
        {
            Directory.Delete(folder);
            folder = Path.GetDirectoryName(folder);
        }
    }

    private static bool IsInside(string path, string folder) => Path.GetFullPath(path).StartsWith(Path.GetFullPath(folder) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);

    private static void ReplaceInTrash(string source, string target)
    {
        if (Directory.Exists(source))
        {
            if (Directory.Exists(target))
                FolderTree.Delete(target);

            Directory.Move(source, target);

            return;
        }

        File.Move(source, target, overwrite: true);
    }

    private void RequireContained(string vault, string relativePath) => ContainedPath.RequireContained(RootOf(vault), VaultPath.Trusted(relativePath));

    private string FileOf(string vault, string relativePath) => ContainedPath.Of(RootOf(vault), VaultPath.Trusted(relativePath));
}
