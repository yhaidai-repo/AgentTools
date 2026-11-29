namespace PowerLoom.Features.Updates.Models;

// One commit of the release branch, as the main branch's updater still reports it; PowerLoom ignores it (the popup shows release notes).
public sealed record ReleaseChange(string Commit, string Subject);
