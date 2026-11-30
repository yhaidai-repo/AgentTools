namespace PowerLoom.Features.Updates.Models;

// The answer to a check: whether the updater pulls the release branch and redeploys now, and the names of the new choices the
// user ticked in the popup, which it applies first.
public sealed record UpdateInstruction(bool Update, IReadOnlyList<string>? Install = null);
