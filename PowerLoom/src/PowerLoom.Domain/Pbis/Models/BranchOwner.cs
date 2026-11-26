namespace PowerLoom.Domain.Pbis.Models;

// The work item a branch belongs to: the top of an item's parents (the item itself when it has none).
public sealed record BranchOwner(int AdoId, string Type, string Title, string? WorkBranch, string? BranchType, string? Tags, string? WorkBaseBranch, DateTime? WorkBaseAt);
