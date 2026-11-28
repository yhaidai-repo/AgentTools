namespace PowerLoom.Features.Updates.Models;

// One commit of the release branch that this PowerLoom doesn't run yet.
public sealed record ReleaseChange(string Commit, string Subject);
