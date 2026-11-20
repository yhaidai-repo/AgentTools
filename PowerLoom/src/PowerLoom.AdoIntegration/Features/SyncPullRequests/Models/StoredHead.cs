namespace PowerLoom.AdoIntegration.Features.SyncPullRequests.Models;

// What a pull request's row says now: the commit the sync stored, and when.
public sealed record StoredHead(string Vault, string RepoId, string Commit, DateTime SyncedAt, bool IsListed);
