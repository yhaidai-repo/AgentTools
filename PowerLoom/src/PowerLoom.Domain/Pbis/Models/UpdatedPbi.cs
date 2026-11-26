namespace PowerLoom.Domain.Pbis.Models;

// A PBI after a patch: the fields that changed and the patchable fields as they are now.
public sealed record UpdatedPbi(int AdoId, IReadOnlyList<string> Changed, string? BranchType, string? Base);
