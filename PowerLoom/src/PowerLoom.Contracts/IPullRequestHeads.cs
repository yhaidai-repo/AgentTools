namespace PowerLoom.Contracts;

// Brings a pull request's stored source commit up to what Azure DevOps has now, before a review is queued on it (the PR sync may
// have failed or lag). The ADO integration does the work.
public interface IPullRequestHeads
{
    // Never throws for what ADO does: a note when the check changed or couldn't settle which commit is queued (head moved; ADO
    // unreachable, refusing or not knowing the PR), a refusal for a PR that is no longer active; empty when the stored commit is
    // current, or the review has no Azure DevOps pull request to ask (a branch review, a GitHub PR). It answers within seconds.
    Task<HeadCheck> RefreshAsync(int prId, CancellationToken cancellation);
}
