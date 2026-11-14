namespace PowerLoom.AdoIntegration.Features.SyncPullRequests.Models;

// What one check raised for the reviewers' new comments: the `pr.newComment` events raised (one batch per PR and check), and the PRs whose threads couldn't be read.
public sealed class CommentEvents
{
    public int Raised { get; set; }

    public int Failed { get; set; }
}
