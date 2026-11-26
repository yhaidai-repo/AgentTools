namespace PowerLoom.Domain.Pbis.Models;

// Where a PBI's work happens: its stored work branch, the branch that work branch starts from, and the active pull requests of the PBI's
// family, which a run in their repo follows (WorkBranchPullRequests).
public sealed record WorkBranchPlace(string Branch, WorkBase Base, IReadOnlyList<PullRequestSource> PullRequests);
