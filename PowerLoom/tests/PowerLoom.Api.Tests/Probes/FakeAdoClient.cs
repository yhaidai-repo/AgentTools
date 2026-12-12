using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;

namespace PowerLoom.Api.Tests.Probes;

// Azure DevOps as the tests need it: a current sprint, a few ids, and whatever a test puts into the lists.
public sealed class FakeAdoClient : IAdoClient
{
    public AdoIteration? CurrentSprint { get; set; } = new("it-7", "Sprint 7", "proj\\Sprint 7", null, null, "current");

    public List<int> QueryResult { get; set; } = [1, 2, 3];

    public List<string> Queries { get; } = [];

    public List<AdoWorkItem> WorkItems { get; set; } = [];

    // A work item read for its full content (no field list) fails as an unexpected error would.
    public bool FailFullWorkItemReads { get; set; }

    public List<AdoRepository> Repositories { get; set; } = [];

    public List<AdoPullRequest> PullRequests { get; set; } = [];

    // "<repoId>:<branch>" → head commit.
    public Dictionary<string, string> BranchHeads { get; } = [];

    // Repos whose refs Azure DevOps refuses, as it does for a repo asked in the wrong project (TF401019).
    public HashSet<string> RefusedRepos { get; } = [];

    public Dictionary<int, AdoPullRequestDetails> Details { get; } = [];

    // PR id → people's comments on its threads.
    public Dictionary<int, List<AdoThreadComment>> Threads { get; } = [];

    // Work item id â†’ its discussion, oldest first.
    public Dictionary<int, List<AdoComment>> Comments { get; } = [];

    // Attachment URL → file; a URL not listed fails like an expired token would.
    public Dictionary<string, AdoDownload> Downloads { get; } = [];

    public Task<IReadOnlyList<int>> QueryIdsAsync(string wiql, CancellationToken cancellation)
    {
        Queries.Add(wiql);

        return Task.FromResult<IReadOnlyList<int>>(QueryResult);
    }

    // The ids read for their full content (no field list), one entry per read id.
    public List<int> FullReads { get; } = [];

    public Task<IReadOnlyList<AdoWorkItem>> GetWorkItemsAsync(IReadOnlyList<int> ids, IReadOnlyList<string>? fields, CancellationToken cancellation)
    {
        if (fields is null)
            FullReads.AddRange(ids);

        if (FailFullWorkItemReads && fields is null)
            throw new InvalidOperationException("synthetic work item failure");

        return Task.FromResult<IReadOnlyList<AdoWorkItem>>(WorkItems.Where(item => ids.Contains(item.Id)).ToList());
    }

    public Task<IReadOnlyList<AdoComment>> GetCommentsAsync(int workItemId, int top, CancellationToken cancellation)
    {
        var comments = Comments.GetValueOrDefault(workItemId, []);

        return Task.FromResult<IReadOnlyList<AdoComment>>(comments.TakeLast(top).ToList());
    }

    public Task<IReadOnlyList<AdoIteration>> GetIterationsAsync(bool onlyCurrent, CancellationToken cancellation)
    {
        return Task.FromResult<IReadOnlyList<AdoIteration>>(CurrentSprint is null ? [] : [CurrentSprint]);
    }

    public Task<IReadOnlyList<AdoRepository>> ListRepositoriesAsync(CancellationToken cancellation) => Task.FromResult<IReadOnlyList<AdoRepository>>(Repositories);

    public Task<IReadOnlyList<AdoPullRequest>> ListActivePullRequestsAsync(CancellationToken cancellation)
    {
        if (Outage is not null)
            throw Outage;

        return Task.FromResult<IReadOnlyList<AdoPullRequest>>(PullRequests.Where(pr => pr.IsActive).ToList());
    }

    // While set, the branch's pull request list throws it, as the real client does when ADO can't be reached.
    public AdoRequestException? BranchPullRequestsOutage { get; set; }

    public Task<IReadOnlyList<AdoPullRequest>> ListBranchPullRequestsAsync(string repoId, string branch, CancellationToken cancellation)
    {
        if (BranchPullRequestsOutage is not null)
        {
            throw BranchPullRequestsOutage;
        }

        var fromBranch = PullRequests.Where(pr => pr.RepoId == repoId && pr.SourceRef == $"refs/heads/{branch}").OrderByDescending(pr => pr.Id).ToList();

        return Task.FromResult<IReadOnlyList<AdoPullRequest>>(fromBranch);
    }

    // While set, the pull request calls (the list and the single read) throw it, as the real client does when ADO fails after its retries.
    public AdoRequestException? Outage { get; set; }

    // The single read never answers (until the caller gives up), as a server that accepts the connection and goes quiet.
    public bool HangPullRequestReads { get; set; }

    public async Task<AdoPullRequest?> GetPullRequestAsync(string repoId, int pullRequestId, CancellationToken cancellation)
    {
        if (Outage is not null)
            throw Outage;

        if (HangPullRequestReads)
            await Task.Delay(Timeout.Infinite, cancellation);

        return PullRequests.FirstOrDefault(pr => pr.Id == pullRequestId);
    }

    // While set, the pull request details read throws it.
    public AdoRequestException? DetailsOutage { get; set; }

    public Task<AdoPullRequestDetails> GetPullRequestDetailsAsync(string repoId, int pullRequestId, CancellationToken cancellation)
    {
        if (DetailsOutage is not null)
            throw DetailsOutage;

        return Task.FromResult(Details.GetValueOrDefault(pullRequestId, new AdoPullRequestDetails(1, [])));
    }

    // While set, the comment read throws it.
    public AdoRequestException? CommentsOutage { get; set; }

    public Task<IReadOnlyList<AdoThreadComment>> GetPullRequestCommentsAsync(string repoId, int pullRequestId, CancellationToken cancellation)
    {
        if (CommentsOutage is not null)
            throw CommentsOutage;

        return Task.FromResult<IReadOnlyList<AdoThreadComment>>(Threads.GetValueOrDefault(pullRequestId, []));
    }

    public Task<string?> GetBranchHeadAsync(string repoId, string branch, CancellationToken cancellation)
    {
        if (RefusedRepos.Contains(repoId))
            throw new AdoRequestException(404, $"TF401019: The Git repository with name or identifier {repoId} does not exist.");

        return Task.FromResult(BranchHeads.GetValueOrDefault($"{repoId}:{branch}"));
    }

    public Task<AdoDownload> DownloadAttachmentAsync(string url, CancellationToken cancellation)
    {
        return Downloads.TryGetValue(url, out var file) ? Task.FromResult(file) : throw new AdoRequestException(203, $"download failed (203 text/html): {url}");
    }
}
