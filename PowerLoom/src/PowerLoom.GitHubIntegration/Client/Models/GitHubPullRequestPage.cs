namespace PowerLoom.GitHubIntegration.Client.Models;

// `Pulls` is null when GitHub answered 304: the list the caller sent the ETag for is unchanged. `ETag` is null when the list is not safe to cache.
public sealed record GitHubPullRequestPage(IReadOnlyList<GitHubPullRequest>? Pulls, string? ETag)
{
    public static GitHubPullRequestPage Unchanged(string etag) => new(null, etag);
}
