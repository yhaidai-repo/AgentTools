namespace PowerLoom.Features.Updates.Models;

// What the web's update popup shows. `CheckedAt` is null until the host's updater has reported once; `CheckProblem`:
// why the checks fail, since `CheckProblemSince`; `RunsInProgress` are the agent runs an update waits for; `ReplacedEdits`
// are the user's edits a deploy replaced, listed until the user dismisses them; `NewChoices` are the apps and options the
// release offers that this install was never asked about, which the popup lists beside Update; `LatestVersion` is the
// offered release's version (CalVer, e.g. 2026.12.3), null when the release has none.
public sealed record UpdateStatus(
    bool Available,
    string? Branch,
    string? CurrentCommit,
    string? LatestCommit,
    int CommitsBehind,
    IReadOnlyList<ReleaseNoteSection> ReleaseNotes,
    DateTime? CheckedAt,
    string? CheckProblem,
    DateTime? CheckProblemSince,
    UpdatePhase Phase,
    string? Message,
    DateTime? PhaseChangedAt,
    int RunsInProgress,
    IReadOnlyList<ReplacedEdit> ReplacedEdits,
    IReadOnlyList<InstallChoice> NewChoices,
    string? LatestVersion);
