namespace PowerLoom.Features.Updates.Models;

// The host's updater after fetching the release branch: the commit PowerLoom runs, the branch's newest, how many commits
// lie between them and the release notes sections the branch has and this checkout doesn't (newest first). `Changes`
// comes from older updaters and is ignored. `Problem`: the check failed (e.g. no network for git fetch); the commits
// are then left out. `NewChoices`: the apps and options the release lists that this install was never asked about and doesn't
// have; the popup asks about them with Update. `LatestVersion`: the release branch's PowerLoom/VERSION, null for a release without it.
public sealed record UpdateCheckReport(
    string? Branch,
    string? CurrentCommit,
    string? LatestCommit,
    int CommitsBehind,
    IReadOnlyList<ReleaseChange>? Changes = null,
    string? Problem = null,
    IReadOnlyList<ReleaseNoteSection>? ReleaseNotes = null,
    IReadOnlyList<InstallChoice>? NewChoices = null,
    string? LatestVersion = null);
