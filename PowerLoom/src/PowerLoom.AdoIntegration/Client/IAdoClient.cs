using PowerLoom.AdoIntegration.Client.Models;

namespace PowerLoom.AdoIntegration.Client;

// Read-only Azure DevOps REST client. Never add write calls: PowerLoom is local-only.
public interface IAdoClient
{
    Task<IReadOnlyList<int>> QueryIdsAsync(string wiql, CancellationToken cancellation);

    // `fields` null (AdoFields.Every): every field and link each work item has.
    Task<IReadOnlyList<AdoWorkItem>> GetWorkItemsAsync(IReadOnlyList<int> ids, IReadOnlyList<string>? fields, CancellationToken cancellation);

    // The newest `top` comments of a work item's discussion, oldest of them first.
    Task<IReadOnlyList<AdoComment>> GetCommentsAsync(int workItemId, int top, CancellationToken cancellation);

    // ADO only accepts `current` as a timeframe filter; without it, all team iterations are returned.
    Task<IReadOnlyList<AdoIteration>> GetIterationsAsync(bool onlyCurrent, CancellationToken cancellation);

    Task<IReadOnlyList<AdoRepository>> ListRepositoriesAsync(CancellationToken cancellation);

    // Every active pull request of the project.
    Task<IReadOnlyList<AdoPullRequest>> ListActivePullRequestsAsync(CancellationToken cancellation);

    // The newest pull requests from a branch of the repo, in any status (active, completed, abandoned).
    Task<IReadOnlyList<AdoPullRequest>> ListBranchPullRequestsAsync(string repoId, string branch, CancellationToken cancellation);

    // One pull request as ADO has it now (its current source commit); null when ADO doesn't know it.
    Task<AdoPullRequest?> GetPullRequestAsync(string repoId, int pullRequestId, CancellationToken cancellation);

    Task<AdoPullRequestDetails> GetPullRequestDetailsAsync(string repoId, int pullRequestId, CancellationToken cancellation);

    // People's comments on the pull request's threads that weren't deleted (system comments left out).
    Task<IReadOnlyList<AdoThreadComment>> GetPullRequestCommentsAsync(string repoId, int pullRequestId, CancellationToken cancellation);

    // A branch's head commit; null when the repo has no such branch (a branch review follows it).
    Task<string?> GetBranchHeadAsync(string repoId, string branch, CancellationToken cancellation);

    // A work item attachment (an `_apis/wit/attachments` link in a PBI), fetched with the vault's token.
    Task<AdoDownload> DownloadAttachmentAsync(string url, CancellationToken cancellation);
}
