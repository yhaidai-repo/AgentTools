namespace PowerLoom.Features.Reviews.FixTask.Models;

// The pull request columns the fix task reads.
public sealed record ReviewFixPullRequest(int Id, string Vault, string Title, string RepoName, string SourceRef, string TargetRef, string WorkItemIds);
