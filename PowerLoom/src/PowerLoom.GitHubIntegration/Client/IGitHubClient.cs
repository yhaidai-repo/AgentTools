using PowerLoom.GitHubIntegration.Client.Models;

namespace PowerLoom.GitHubIntegration.Client;

// GitHub's REST API as PowerLoom reads it; nothing is ever written to GitHub.
public interface IGitHubClient
{
    /// <summary>The token's user (its login).</summary>
    Task<string> GetLoginAsync(CancellationToken cancellation);

    /// <summary>Every repo the token can read.</summary>
    Task<IReadOnlyList<GitHubRepository>> ListRepositoriesAsync(CancellationToken cancellation);

    /// <summary>Open pull requests of a repo. With an ETag from an earlier answer, GitHub's 304 comes back as an unchanged page (no list).</summary>
    Task<GitHubPullRequestPage> ListOpenPullRequestsAsync(string owner, string repo, string? etag, CancellationToken cancellation);

    /// <summary>Open pull requests the user has reviewed, as `owner/repo#number`.</summary>
    Task<IReadOnlyList<string>> ListReviewedPullRequestsAsync(string login, CancellationToken cancellation);
}
