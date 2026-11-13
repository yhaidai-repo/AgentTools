namespace PowerLoom.Infrastructure.VaultScan.Models;

// One record read from a project's open-questions, known-issues or facts register note (the vault rules' record layout).
// `RecheckAfter` is a fact's date of the next re-check; other records have none.
public sealed record RegisterRecord(string Id, string Title, string Status, bool Resolved, string? Created, string? Updated, string? RecheckAfter = null);
