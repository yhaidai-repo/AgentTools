namespace PowerLoom.Infrastructure.Vaults;

// Text files of a vault. Writes are atomic (a temp file, then a rename): a reader, or the inline write of a chat note
// next to a background render, never sees a half-written file.
public sealed class VaultFiles(VaultRoots roots)
{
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

        RequireVaultFolder(vault);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        await File.WriteAllTextAsync(temp, text, cancellation);
        File.Move(temp, file, overwrite: true);
    }

    // The vault's own folder (VaultInitializer makes it); a write never creates it, so a vault that is not mounted is not filled.
    public bool FolderExists(string vault) => Directory.Exists(roots.RootOf(vault));

    public static string NotMountedMessage(string vault) => $"The folder of vault {vault} is missing: it may not be mounted. Nothing was written.";

    public bool Exists(string vault, string relativePath) => File.Exists(FileOf(vault, relativePath));

    // For a read, change and write back that another process may do at the same time; null when it stays busy.
    public Task<NoteLock?> LockAsync(string vault, string relativePath, CancellationToken cancellation) => NoteLock.TryEnterAsync(FileOf(vault, relativePath), cancellation);

    private void RequireVaultFolder(string vault)
    {
        if (!FolderExists(vault))
            throw new VaultNotMountedException(NotMountedMessage(vault));
    }

    private string FileOf(string vault, string relativePath) => Path.Combine(roots.RootOf(vault), VaultPath.Trusted(relativePath));
}
