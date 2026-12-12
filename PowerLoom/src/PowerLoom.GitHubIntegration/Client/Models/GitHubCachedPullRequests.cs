namespace PowerLoom.GitHubIntegration.Client.Models;

public sealed record GitHubCachedPullRequests(string ETag, IReadOnlyList<GitHubPullRequest> Pulls);
