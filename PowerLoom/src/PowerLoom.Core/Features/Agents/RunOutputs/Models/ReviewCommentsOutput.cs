namespace PowerLoom.Features.Agents.RunOutputs.Models;

// A review run's decisions on the pull request's comments and the comments it added. `LocalRepoCommit` is the commit a
// local-repo or runner review moves its head to (null for any other review).
public sealed record ReviewCommentsOutput(int PrId, string Commit, string? LocalRepoCommit, List<string> OutdatedIds, List<ReviewCommentUpdate> Updates, List<NewReviewComment> Comments);
