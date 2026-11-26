namespace PowerLoom.AdoIntegration.Features.SyncPullRequests.Models;

// A work item one pull request comment links.
public sealed record CommentReference(int ThreadId, int CommentId, int WorkItemId);
