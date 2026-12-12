namespace PowerLoom.AdoIntegration.Client.Models;

// `Status`: null where the call only returns active ones. `ClosedDate`: when a completed or abandoned PR closed. `Reviewers`: people named on the PR (not groups), as unique names (e-mail). `Url`: the PR's page in the ADO web UI.
public sealed record AdoPullRequest(
    int Id,
    string RepoId,
    string RepoName,
    string Title,
    string? Description,
    bool IsDraft,
    string? Author,
    string SourceRef,
    string TargetRef,
    string? SourceCommit,
    string? TargetCommit,
    IReadOnlyList<string> Reviewers,
    string? CreatedAt,
    string Url,
    string? Status = null,
    DateTime? ClosedDate = null)
{
    // The list asks for active ones only; a single PR read says: active, completed or abandoned.
    public bool IsActive => Status is null || Status == "active";
}
