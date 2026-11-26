namespace PowerLoom.Domain.Pbis.Models;

// An active pull request of a PBI: its id, the repo it is in and the branch it comes from.
public sealed record PullRequestSource(int Id, string RepoName, string Branch);
