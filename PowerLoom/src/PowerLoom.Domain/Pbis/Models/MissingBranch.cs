namespace PowerLoom.Domain.Pbis.Models;

// Why a branch can't be the PBI's base because its remote doesn't have it, or null (IRemoteBranches.MissingAsync).
public delegate Task<string?> MissingBranch(int adoId, string branch, CancellationToken cancellation);
