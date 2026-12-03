namespace PowerLoom.Features.Updates.Models;

// The stored `update` config row.
public sealed class UpdateRecord
{
    public string? Branch { get; set; }

    public string? CurrentCommit { get; set; }

    public string? LatestCommit { get; set; }

    public string? LatestVersion { get; set; }

    public int CommitsBehind { get; set; }

    public List<ReleaseNoteSection> ReleaseNotes { get; set; } = [];

    public List<InstallChoice> NewChoices { get; set; } = [];

    public List<string> Install { get; set; } = [];

    public DateTime? CheckedAt { get; set; }

    public string? CheckProblem { get; set; }

    public DateTime? CheckProblemSince { get; set; }

    public UpdatePhase Phase { get; set; }

    public string? Message { get; set; }

    public DateTime? PhaseChangedAt { get; set; }
}
