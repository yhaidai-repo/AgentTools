using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.SyncPullRequests.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Contracts;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Reviews;

namespace PowerLoom.AdoIntegration.Features.SyncPullRequests;

// Before a review is queued, asks Azure DevOps for the PR's current source commit: a moved head is written to the row the way the
// sync writes it (PullRequestSync.UpsertAsync), so the review is pinned to the commit the PR has now. The PR sync fails or lags
// at times; a review of an old commit wastes a run. A branch review or a GitHub PR has no ADO pull request: no check.
// The user waits on this (the Queue button, the review_queue tool, one PR after the other), so it has its own short budget: two
// attempts and a deadline for the whole check. Past it the review queues on the stored commit and the note says so.
public sealed class PullRequestHeads(PowerLoomDbContext db, AdoSettingsStore settings, IAdoClientFactory clients, PullRequestSync sync) : IPullRequestHeads
{
    public const int Attempts = 2;
    public static readonly TimeSpan Deadline = TimeSpan.FromSeconds(8);
    public static readonly TimeSpan FirstWait = TimeSpan.FromMilliseconds(500);

    private const int ShortShaLength = 8;

    public async Task<HeadCheck> RefreshAsync(int prId, CancellationToken cancellation)
    {
        var stored = await db.PullRequests.AsNoTracking().Where(row => row.Id == prId && (row.Origin == PullRequestOrigin.Sync || row.Origin == PullRequestOrigin.User))
            .Select(row => new StoredHead(row.Vault, row.RepoId, row.SourceCommit, row.SyncedAt, row.IsListed)).SingleOrDefaultAsync(cancellation);

        return stored is null ? new HeadCheck() : await CheckAsync(prId, stored, cancellation);
    }

    private async Task<HeadCheck> CheckAsync(int prId, StoredHead stored, CancellationToken cancellation)
    {
        var ado = await settings.ReadAdoAsync(stored.Vault, cancellation);

        if (ado is null || !ado.IsConfigured)
            return Note(stored, "ADO can't be asked: its settings are not set up");

        using var budget = CancellationTokenSource.CreateLinkedTokenSource(cancellation);

        budget.CancelAfter(Deadline);

        try
        {
            return await CompareAsync(prId, stored, await ClientAsync(stored, ado, cancellation), budget.Token);
        }
        catch (AdoRequestException error)
        {
            return Note(stored, Reason(error));
        }
        catch (OperationCanceledException) when (!cancellation.IsCancellationRequested)
        {
            return Note(stored, $"ADO unreachable: no answer within {Deadline.TotalSeconds:0} s");
        }
    }

    // The repo's own ADO project (a repo of another project answers 404 in the vault's), like the branch refresh and Add review.
    private async Task<IAdoClient> ClientAsync(StoredHead stored, AdoSettings ado, CancellationToken cancellation)
    {
        var project = await db.Repos.Where(repo => repo.Vault == stored.Vault && repo.Id == stored.RepoId).Select(repo => repo.AdoProject).FirstOrDefaultAsync(cancellation);

        return clients.For(AdoRepoConnection.For(ado, project), new AdoRetryPolicy(Attempts, FirstWait));
    }

    private async Task<HeadCheck> CompareAsync(int prId, StoredHead stored, IAdoClient client, CancellationToken cancellation)
    {
        var current = await client.GetPullRequestAsync(stored.RepoId, prId, cancellation);

        if (current is null)
            return Note(stored, "Azure DevOps doesn't know this pull request any more");

        if (!current.IsActive)
            return new HeadCheck(Refusal: $"The PR was {current.Status} in Azure DevOps: it is not queued (the next sync closes its review).");

        if (current.SourceCommit is null || current.SourceCommit == stored.Commit)
            return new HeadCheck();

        return await MirrorAsync(prId, stored, current, client, cancellation);
    }

    // The sync's own write; a PR that isn't listed (closed review) stays unlisted. A write that fails leaves the stored commit.
    private async Task<HeadCheck> MirrorAsync(int prId, StoredHead stored, AdoPullRequest current, IAdoClient client, CancellationToken cancellation)
    {
        try
        {
            await sync.UpsertAsync(stored.Vault, client, current, cancellation);

            if (!stored.IsListed)
                await db.PullRequests.Where(row => row.Id == prId).ExecuteUpdateAsync(set => set.SetProperty(row => row.IsListed, false), cancellation);
        }
        catch (Exception error) when (error is JsonException or DbUpdateException)
        {
            db.ChangeTracker.Clear();

            return Note(stored, $"the PR's new head {Short(current.SourceCommit!)} could not be stored ({error.Message})");
        }

        return new HeadCheck($"The PR's head moved from {Short(stored.Commit)} to {Short(current.SourceCommit!)} since the last sync at {stored.SyncedAt:u}; queued on the current head.");
    }

    private static string Reason(AdoRequestException error) => error.Status switch
    {
        401 or 403 => $"ADO refused the token ({error.Message})",
        404 => $"ADO has no such repository or pull request ({error.Message})",
        0 or 429 or >= 500 => $"ADO unreachable ({error.Message})",
        _ => $"ADO answered an error ({error.Message})",
    };

    private static HeadCheck Note(StoredHead stored, string reason)
    {
        return new HeadCheck($"{reason}; queued on {Short(stored.Commit)} from the last sync at {stored.SyncedAt:u}.");
    }

    private static string Short(string commit) => commit[..Math.Min(commit.Length, ShortShaLength)];
}
