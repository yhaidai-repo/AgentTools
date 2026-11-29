namespace PowerLoom.Features.Updates.Models;

// The host's updater after fetching the release branch: the commit PowerLoom runs, the branch's newest, and the changes
// between them (newest first). `Problem`: the check failed (e.g. no network for git fetch); the commits are then left out.
public sealed record UpdateCheckReport(string? Branch, string? CurrentCommit, string? LatestCommit, int CommitsBehind, IReadOnlyList<ReleaseChange>? Changes, string? Problem = null);
