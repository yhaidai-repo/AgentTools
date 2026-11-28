namespace PowerLoom.Features.Updates.Models;

// The answer to a check: whether the updater pulls the release branch and redeploys now.
public sealed record UpdateInstruction(bool Update);
