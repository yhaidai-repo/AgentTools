namespace PowerLoom.Infrastructure.Backlog.Models;

// What decides where a work item's folder is: its parent, its title (for a first slug) and the folder it has now.
public sealed record PbiPlace(int AdoId, string Title, int? ParentId, string? VaultPath, string Vault);
