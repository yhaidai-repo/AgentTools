namespace PowerLoom.Infrastructure.Vaults;

// A write VaultFiles refused because the vault's own folder is missing. Callers that can return a reason check
// VaultFiles.FolderExists first; this stops any other writer from creating the folder.
public sealed class VaultNotMountedException(string message) : InvalidOperationException(message);
