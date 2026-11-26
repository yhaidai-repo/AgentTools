using PowerLoom.Contracts;

namespace PowerLoom.Infrastructure.Vaults;

// Text files of a vault. Writes are atomic (a temp file, then a rename): a reader, or the inline write of a chat note
// next to a background render, never sees a half-written file.
public class VaultFiles(VaultRoots roots)
{
    public async Task<string?> ReadTextAsync(string vault, string relativePath, CancellationToken cancellation)
    {
        var file = FileOf(vault, relativePath);

        if (!File.Exists(file))
            return null;

        return await File.ReadAllTextAsync(file, cancellation);
    }

    public virtual async Task WriteTextAsync(string vault, string relativePath, string text, CancellationToken cancellation)
    {
        var file = FileOf(vault, relativePath);
        var temp = $"{file}.{Guid.NewGuid():N}.tmp";

        RequireVaultFolder(vault);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        RequireContained(vault, relativePath);
        await File.WriteAllTextAsync(temp, text, cancellation);
        File.Move(temp, file, overwrite: true);
    }

    // The folder a note will sit in, made before its lock is taken; a vault that is not mounted is not filled.
    public void EnsureFolderOf(string vault, string relativePath)
    {
        RequireVaultFolder(vault);
        Directory.CreateDirectory(Path.GetDirectoryName(FileOf(vault, relativePath))!);
    }

    // The files of a folder of the vault (names only), none when the folder isn't there.
    public IReadOnlyList<string> FilesIn(string vault, string relativeFolder)
    {
        var folder = FileOf(vault, relativeFolder);

        return Directory.Exists(folder) ? Directory.EnumerateFiles(folder).Select(file => Path.GetFileName(file)).Order(StringComparer.Ordinal).ToList() : [];
    }

    // Writes the note only when there is none (a second process, or an earlier run, may have made it): false when it exists, nothing changed.
    // The text goes to a temp file first and is moved without overwriting, so a reader never sees half a note and a crash leaves no partial one.
    public async Task<bool> TryCreateTextAsync(string vault, string relativePath, string text, CancellationToken cancellation)
    {
        var file = FileOf(vault, relativePath);
        var temp = $"{file}.{Guid.NewGuid():N}.tmp";

        RequireVaultFolder(vault);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        RequireContained(vault, relativePath);

        try
        {
            await File.WriteAllTextAsync(temp, text, new System.Text.UTF8Encoding(false), cancellation);
            File.Move(temp, file, overwrite: false);

            return true;
        }
        catch (IOException) when (File.Exists(file))
        {
            return false;
        }
        finally
        {
            File.Delete(temp);
        }
    }

    public void Delete(string vault, string relativePath) => File.Delete(FileOf(vault, relativePath));

    // An emptied folder goes; one that still holds files stays.
    public void DeleteFolderIfEmpty(string vault, string relativeFolder)
    {
        var folder = FileOf(vault, relativeFolder);

        if (Directory.Exists(folder) && !Directory.EnumerateFileSystemEntries(folder).Any())
            Directory.Delete(folder);
    }

    // The vault's own folder (VaultInitializer makes it); a write never creates it, so a vault that is not mounted is not filled.
    public bool FolderExists(string vault) => Directory.Exists(roots.RootOf(vault));

    public static string NotMountedMessage(string vault) => $"The folder of vault {vault} is missing: it may not be mounted. Nothing was written.";

    public bool Exists(string vault, string relativePath) => File.Exists(FileOf(vault, relativePath));

    // For a read, change and write back that another process may do at the same time; null when it stays busy.
    public Task<NoteLock?> LockAsync(string vault, string relativePath, CancellationToken cancellation)
    {
        var note = FileOf(vault, relativePath);

        // The lock file is opened for writing too, so a link in its place is refused like one in the note's.
        ContainedPath.RequireContained(roots.RootOf(vault), NoteLock.LockFileOf(note));

        return NoteLock.TryEnterAsync(note, cancellation);
    }

    // Locks the notes in the order given, so two changes that lock the same notes never wait on each other; none is held when one stays busy.
    public async Task<Outcome<HeldNotes>> LockAllAsync(string vault, IEnumerable<string> paths, CancellationToken cancellation)
    {
        var held = new HeldNotes();

        foreach (var path in paths)
        {
            EnsureFolderOf(vault, path);

            var entered = await LockAsync(vault, path, cancellation);

            if (entered is null)
            {
                held.Dispose();

                return Outcome<HeldNotes>.Failure(Problem.Conflict($"{path} is being written by another process: try again in a moment."));
            }

            held.Add(entered);
        }

        return Outcome<HeldNotes>.Success(held);
    }

    public bool FolderOfExists(string vault, string relativePath) => Directory.Exists(Path.GetDirectoryName(FileOf(vault, relativePath)));

    // Only for a note that is gone (trashed or deleted), after its lock is released: a lock file of a note that stays is never unlinked.
    public void DeleteLockFile(string vault, string relativePath)
    {
        try
        {
            File.Delete(NoteLock.LockFileOf(FileOf(vault, relativePath)));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            // Another writer holds it right now; the file stays, as an unused lock does.
        }
    }

    private void RequireVaultFolder(string vault)
    {
        if (!FolderExists(vault))
            throw new VaultNotMountedException(NotMountedMessage(vault));
    }

    private void RequireContained(string vault, string relativePath) => ContainedPath.RequireContained(roots.RootOf(vault), VaultPath.Trusted(relativePath));

    private string FileOf(string vault, string relativePath) => ContainedPath.Of(roots.RootOf(vault), VaultPath.Trusted(relativePath));
}
