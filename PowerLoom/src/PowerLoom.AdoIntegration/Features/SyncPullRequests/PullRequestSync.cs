using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.SyncPullRequests.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Contracts;
using PowerLoom.Domain.Repos;
using PowerLoom.Domain.Reviews;
using PowerLoom.Features.Flows;
using PowerLoom.Infrastructure.LocalBranches;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Reviews;
using PowerLoom.Persistence.Settings;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace PowerLoom.AdoIntegration.Features.SyncPullRequests;

// One check of the vault's pull requests; the database only (the review's notes come from the review runs).
public sealed class PullRequestSync(PowerLoomDbContext db, ILocalBranches localBranches, IAdoClientFactory clients, SyncTriggerPublisher triggers, BugReferences bugReferences, CommentWorkItemLinker linker, BranchReviewMove move)
{
    private const string Actor = "pull-requests";
    private const string UnlistedReason = "The PR was completed or abandoned in Azure DevOps, or you're no longer a reviewer.";
    private const string BranchGoneReason = "The branch was deleted in Azure DevOps.";
    private const string PcBranchGoneReason = "The branch is gone from this PC and isn't in Azure DevOps.";
    private const string RepoNotSelectedReason = "Its repo isn't selected for code review in Settings, or is disabled there.";
    private const int CommentsKeyLength = 12;
    private const int RememberAttempts = 3;
    private static readonly TimeSpan RememberRetryDelay = TimeSpan.FromMilliseconds(200);

    // Per vault: set once the comments that were there before the events existed were counted as seen.
    public const string CommentsSeededSetting = "prCommentsSeeded";

    public async Task<string> RunAsync(string vault, AdoSettings ado, PullRequestSettings settings, IAdoClient client, long? runId, CancellationToken cancellation)
    {
        // A review deleted in PowerLoom stays deleted (user decision 2026-10-06).
        var deleted = (await db.DeletedPullRequests.Select(row => row.Id).ToListAsync(cancellation)).ToHashSet();
        var active = (await client.ListActivePullRequestsAsync(cancellation)).Where(pr => !deleted.Contains(pr.Id)).ToList();
        var mine = active.Where(pr => PullRequestFilter.IsMine(pr, ado.User)).ToList();
        var disabled = await RepoCatalog.DisabledIdsAsync(db, vault, cancellation);
        var listed = mine.Where(pr => PullRequestFilter.IsSelectedRepo(pr, settings.Repos) && !disabled.Contains(pr.RepoId)).Concat(await UserAddedAsync(vault, active, cancellation)).DistinctBy(pr => pr.Id).ToList();
        var changed = await ChangedAsync(listed, cancellation);
        var updated = changed.Take(settings.MaxPullRequestsPerRun).ToList();

        foreach (var pr in updated)
            await UpsertAsync(vault, client, pr, cancellation);

        await MarkListedAsync(listed, cancellation);

        // Order: the unlisted check runs before the branch reviews, so a PR a branch review was just moved into isn't closed in the
        // same run; the branch reviews run before new reviews, so a take-over brings the branch's whole review into the PR before
        // an empty one is added for it (D14).
        var closed = await CloseUnlistedAsync(vault, listed, mine, cancellation);
        var branches = await RefreshBranchReviewsAsync(vault, ado, client, cancellation);
        var added = await AddNewReviewsAsync(listed, cancellation);
        var comments = await RaiseReviewerCommentsAsync(vault, listed, ado, client, runId, cancellation);

        await RaiseAssignedAsync(vault, added, mine, cancellation);

        var branchNote = branches > 0 ? $", {branches} branch review(s) moved or closed" : "";

        return Summary(listed.Count, mine.Count - listed.Count, updated.Count, changed.Count - updated.Count, added.Count, closed, comments) + branchNote;
    }

    private static string Summary(int listed, int notSelected, int updated, int waiting, int added, int closed, CommentEvents comments)
    {
        var notSelectedNote = notSelected > 0 ? $" ({notSelected} more in repos not selected or disabled)" : "";
        var waitingNote = waiting > 0 ? $" ({waiting} next run)" : "";
        var failedNote = comments.Failed > 0 ? $" ({comments.Failed} PR(s) whose threads couldn't be read)" : "";

        return $"{listed} PR(s) you review{notSelectedNote}, {updated} updated{waitingNote}, {added} new review(s), {closed} closed, {comments.Raised} reviewer comment event(s){failedNote}";
    }

    // New PRs and PRs with a new push need their details (pushes, linked work items); the rest are unchanged.
    private async Task<List<AdoPullRequest>> ChangedAsync(List<AdoPullRequest> listed, CancellationToken cancellation)
    {
        var known = await KnownAsync(listed.Select(pr => pr.Id).ToList(), cancellation);

        return listed.Where(pr => !known.TryGetValue(pr.Id, out var row) || row.SourceCommit != pr.SourceCommit || row.IsDraft != pr.IsDraft).ToList();
    }

    private async Task<Dictionary<int, PullRequest>> KnownAsync(List<int> ids, CancellationToken cancellation)
    {
        return await db.PullRequests.AsNoTracking().Where(row => ids.Contains(row.Id)).ToDictionaryAsync(row => row.Id, cancellation);
    }

    public async Task UpsertAsync(string vault, IAdoClient client, AdoPullRequest pr, CancellationToken cancellation)
    {
        var details = await client.GetPullRequestDetailsAsync(pr.RepoId, pr.Id, cancellation);
        var row = await db.PullRequests.SingleOrDefaultAsync(entry => entry.Id == pr.Id, cancellation);

        if (row is null)
            db.PullRequests.Add(row = new PullRequest { Id = pr.Id, Vault = vault });

        PullRequestMirror.Mirror(row, pr, details);

        await db.SaveChangesAsync(cancellation);
    }


    // PRs the user added by their branch (user decision 2026-10-21) stay listed while they are active, whoever's they are.
    private async Task<List<AdoPullRequest>> UserAddedAsync(string vault, List<AdoPullRequest> active, CancellationToken cancellation)
    {
        var ids = await db.PullRequests.Where(row => row.Vault == vault && row.Origin == PullRequestOrigin.User).Select(row => row.Id).ToListAsync(cancellation);

        return active.Where(pr => ids.Contains(pr.Id) && pr.SourceCommit is not null).ToList();
    }

    // A branch review follows its branch: in Azure DevOps (a push moves its head, the list shows new commits), else on the
    // PC through DevHub (a branch pushed since becomes an ADO branch review); gone from both, it closes.
    private async Task<int> RefreshBranchReviewsAsync(string vault, AdoSettings ado, IAdoClient vaultClient, CancellationToken cancellation)
    {
        var rows = await db.PullRequests.Where(row => row.Vault == vault && (row.Origin == PullRequestOrigin.Local || row.Origin == PullRequestOrigin.Pc) && row.IsListed).Select(row => new { Row = row, AddedAt = (DateTime?)row.CodeReview!.CreatedAt }).ToListAsync(cancellation);
        var projects = await RepoProjectsAsync(vault, rows.Select(entry => entry.Row).ToList(), cancellation);
        var changed = 0;

        foreach (var entry in rows)
        {
            changed += await RefreshBranchReviewAsync(entry.Row, entry.AddedAt, ClientOf(entry.Row, projects, ado, vaultClient), cancellation) ? 1 : 0;
        }

        return changed;
    }

    private async Task<Dictionary<string, string>> RepoProjectsAsync(string vault, List<PullRequest> rows, CancellationToken cancellation)
    {
        var ids = rows.Select(row => row.RepoId).Distinct().ToList();

        return await db.Repos.Where(repo => repo.Vault == vault && ids.Contains(repo.Id)).ToDictionaryAsync(repo => repo.Id, repo => repo.AdoProject, cancellation);
    }

    // A branch review's refs are read in its repo's own ADO project (AdoRepoConnection).
    private IAdoClient ClientOf(PullRequest row, Dictionary<string, string> projects, AdoSettings ado, IAdoClient vaultClient)
    {
        var project = projects.GetValueOrDefault(row.RepoId);

        return string.IsNullOrWhiteSpace(project) || project == ado.Project ? vaultClient : clients.For(AdoRepoConnection.For(ado, project));
    }

    // The branch's PR decides first: an active one takes the review over (D14), a completed or abandoned one closes it.
    private async Task<bool> RefreshBranchReviewAsync(PullRequest row, DateTime? addedAt, IAdoClient client, CancellationToken cancellation)
    {
        var branch = BranchRefs.NameOf(row.SourceRef);
        var pullRequests = await BranchPullRequestsAsync(row, branch, client, cancellation);

        if (pullRequests is null)
        {
            return false;
        }

        var pr = await FollowedPullRequestAsync(pullRequests, addedAt, cancellation);

        if (pr is null)
        {
            return await FollowBranchAsync(row, branch, client, cancellation);
        }

        if (!pr.IsActive)
        {
            return await CloseForPullRequestAsync(row, pr, cancellation);
        }

        return await TakeOverAsync(row, pr, client, cancellation);
    }

    private static async Task<IReadOnlyList<AdoPullRequest>?> BranchPullRequestsAsync(PullRequest row, string branch, IAdoClient client, CancellationToken cancellation)
    {
        try
        {
            return await client.ListBranchPullRequestsAsync(row.RepoId, branch, cancellation);
        }
        catch (AdoRequestException error) when (!error.IsUnreachable)
        {
            return null;
        }
    }

    // The newest active PR wins, else the newest closed one (D15); a PR that closed before the branch review was added is ignored
    // (reviewer decision 2026-12-10). An active PR whose review was deleted in PowerLoom stays deleted (user decision 2026-10-06),
    // so the branch review keeps following its branch.
    private async Task<AdoPullRequest?> FollowedPullRequestAsync(IReadOnlyList<AdoPullRequest> pullRequests, DateTime? addedAt, CancellationToken cancellation)
    {
        var pr = pullRequests.Where(entry => entry.IsActive || ClosedSince(entry, addedAt)).OrderByDescending(entry => entry.IsActive).ThenByDescending(entry => entry.Id).FirstOrDefault();

        if (pr is null || !pr.IsActive)
        {
            return pr;
        }

        return await db.DeletedPullRequests.AnyAsync(row => row.Id == pr.Id, cancellation) ? null : pr;
    }

    // A closed PR without a date, or a review without its creation time, counts as closed since.
    private static bool ClosedSince(AdoPullRequest pr, DateTime? addedAt) => pr.ClosedDate is null || addedAt is null || pr.ClosedDate > addedAt;

    private async Task<bool> CloseForPullRequestAsync(PullRequest row, AdoPullRequest pr, CancellationToken cancellation)
    {
        await UnlistAsync(row, $"PR !{pr.Id} {pr.Status} in Azure DevOps", cancellation);

        return true;
    }

    // A PR whose source commit ADO hasn't computed yet, or a review run still writing to the branch's review (its comments
    // carry the branch's id), is taken over by a later run.
    private async Task<bool> TakeOverAsync(PullRequest row, AdoPullRequest pr, IAdoClient client, CancellationToken cancellation)
    {
        if (pr.SourceCommit is null || await IsBeingReviewedAsync(row.Id, cancellation))
        {
            return false;
        }

        var details = await DetailsAsync(pr, client, cancellation);

        if (details is null)
        {
            return false;
        }

        await move.MoveAsync(row, pr, details, cancellation);

        return true;
    }

    private Task<bool> IsBeingReviewedAsync(int prId, CancellationToken cancellation)
    {
        return ReviewTasks.Of(db, prId).AnyAsync(item => item.Status == ItemStatus.InProgress, cancellation);
    }

    private static async Task<AdoPullRequestDetails?> DetailsAsync(AdoPullRequest pr, IAdoClient client, CancellationToken cancellation)
    {
        try
        {
            return await client.GetPullRequestDetailsAsync(pr.RepoId, pr.Id, cancellation);
        }
        catch (AdoRequestException error) when (!error.IsUnreachable)
        {
            return null;
        }
    }

    private async Task<bool> FollowBranchAsync(PullRequest row, string branch, IAdoClient client, CancellationToken cancellation)
    {
        var ado = await AdoHeadAsync(row, branch, client, cancellation);

        if (!ado.Known)
            return false;

        if (ado.Head is not null)
            return await MoveAsync(row, ado.Head, PullRequestOrigin.Local, cancellation);

        var onPc = await localBranches.FindAsync(row.Vault, row.RepoName, branch, cancellation);

        if (onPc.Head is not null)
            return await MoveAsync(row, onPc.Head, PullRequestOrigin.Pc, cancellation);

        // DevHub off: a PC branch is unknown, so it stays; an ADO branch that is gone closes as before.
        if (!onPc.Reachable && row.Origin == PullRequestOrigin.Pc)
            return false;

        await UnlistAsync(row, row.Origin == PullRequestOrigin.Pc ? PcBranchGoneReason : BranchGoneReason, cancellation);

        return true;
    }

    private static async Task<(bool Known, string? Head)> AdoHeadAsync(PullRequest row, string branch, IAdoClient client, CancellationToken cancellation)
    {
        try
        {
            return (true, await client.GetBranchHeadAsync(row.RepoId, branch, cancellation));
        }
        catch (AdoRequestException error) when (!error.IsUnreachable)
        {
            return (false, null);
        }
    }

    // A PC branch that got pushed gets its ADO page.
    private async Task<bool> MoveAsync(PullRequest row, string head, string origin, CancellationToken cancellation)
    {
        if (head == row.SourceCommit && origin == row.Origin)
            return false;

        if (origin == PullRequestOrigin.Local && row.Origin == PullRequestOrigin.Pc)
            row.Url = BranchRefs.WebUrl(await db.Repos.Where(repo => repo.Id == row.RepoId).Select(repo => repo.RemoteUrl).FirstOrDefaultAsync(cancellation) ?? "", BranchRefs.NameOf(row.SourceRef));

        row.SourceCommit = head;
        row.Origin = origin;
        row.SyncedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(cancellation);

        return true;
    }

    // A PR that comes back to the list (e.g. you were added as a reviewer again) is listed again; its review stays as
    // it was.
    private async Task MarkListedAsync(List<AdoPullRequest> listed, CancellationToken cancellation)
    {
        var ids = listed.Select(pr => pr.Id).ToList();

        await db.PullRequests.Where(row => ids.Contains(row.Id) && !row.IsListed).ExecuteUpdateAsync(set => set.SetProperty(row => row.IsListed, true), cancellation);
    }

    // A PR newly listed for the user (its review was just created) is raised as `pr.assigned`; a PR the user added by its branch
    // isn't assigned to them. Nothing is queued: the flows that listen decide what runs (user decision 2026-11-11).
    private async Task RaiseAssignedAsync(string vault, List<int> added, List<AdoPullRequest> mine, CancellationToken cancellation)
    {
        var raised = mine.Where(pr => added.Contains(pr.Id)).Select(pr => new SyncTriggerRaised(vault, FlowTriggers.PrAssigned, pr.Id.ToString(), new SyncTriggerPayload(pr.Title, "", PrId: pr.Id, Commit: pr.SourceCommit))).ToList();

        await triggers.PublishUnrecordedAsync(raised, cancellation);
    }

    // Drafts wait until they're published; a PR whose details wait for the next run gets its review then. No task: the
    // user starts the review.
    private async Task<List<int>> AddNewReviewsAsync(List<AdoPullRequest> listed, CancellationToken cancellation)
    {
        var ids = listed.Where(pr => !pr.IsDraft).Select(pr => pr.Id).ToList();
        var unreviewed = await db.PullRequests.Where(pr => ids.Contains(pr.Id) && pr.CodeReview == null).Select(pr => pr.Id).ToListAsync(cancellation);

        db.CodeReviews.AddRange(unreviewed.Select(id => new CodeReview { PrId = id }));

        await db.SaveChangesAsync(cancellation);

        return unreviewed;
    }

    // A PR that left the list: completed or abandoned, no longer yours to review, or its repo was deselected or disabled
    // (`mine`: your PRs before the repo filter, so the reason says which). Only Azure DevOps PRs: branch reviews have no PR
    // to leave it, and GitHub's PRs have their own check.
    private async Task<int> CloseUnlistedAsync(string vault, List<AdoPullRequest> listed, List<AdoPullRequest> mine, CancellationToken cancellation)
    {
        var listedIds = listed.Select(pr => pr.Id).ToList();
        var mineIds = mine.Select(pr => pr.Id).ToHashSet();
        var gone = await db.PullRequests.Where(row => row.Vault == vault && (row.IsListed || row.CodeReview != null && row.CodeReview.Status == ReviewStatus.Active) && !listedIds.Contains(row.Id) && (row.Origin == PullRequestOrigin.Sync || row.Origin == PullRequestOrigin.User)).ToListAsync(cancellation);

        var closed = 0;
        foreach (var pr in gone)
            if (await UnlistAsync(pr, mineIds.Contains(pr.Id) ? RepoNotSelectedReason : UnlistedReason, cancellation)) closed++;

        return closed;
    }

    // Other reviewers' new comments on a reviewed PR are raised as `pr.newComment`, never queued as a review task (user decision
    // 2026-11-11), as one batch per PR and sync that lists the comments (user decision 2026-11-14): every comment the check found new
    // is in that one event, and a comment is never in two (the review remembers what the sync saw). No new comment, no event: a push alone or an edited comment raises nothing. Each comment counts once: the review
    // remembers what the sync saw, so a run that fails doesn't raise again. The first check of a review counts only comments posted
    // after it was reviewed. Your comments and the PR author's raise nothing; a PR with a review task open waits for it to finish.
    // The first check of a vault only counts the comments that are there as seen (SeedCommentsAsync), so history raises nothing.
    private async Task<CommentEvents> RaiseReviewerCommentsAsync(string vault, List<AdoPullRequest> listed, AdoSettings ado, IAdoClient client, long? runId, CancellationToken cancellation)
    {
        var prs = listed.Where(pr => !pr.IsDraft).ToDictionary(pr => pr.Id);
        var ids = prs.Keys.ToList();
        var reviews = await db.CodeReviews.Where(review => ids.Contains(review.PrId) && review.Status == ReviewStatus.Active && review.ReviewedAt != null).ToListAsync(cancellation);
        var events = new CommentEvents();

        if (await VaultSettings.ReadRawAsync(db, vault, CommentsSeededSetting, cancellation) is null)
        {
            return await SeedCommentsAsync(vault, reviews, prs, ado, client, runId, events, cancellation);
        }

        foreach (var review in reviews)
            await RaiseReviewCommentsAsync(vault, review, prs[review.PrId], ado, client, runId, events, cancellation);

        return events;
    }

    // Counts every comment of the reviewed PRs as seen, raising nothing. The vault is seeded once all its PRs were read; one that
    // couldn't be read keeps the seed for the next check, so no review falls back to "comments after it was reviewed".
    private async Task<CommentEvents> SeedCommentsAsync(string vault, List<CodeReview> reviews, Dictionary<int, AdoPullRequest> prs, AdoSettings ado, IAdoClient client, long? runId, CommentEvents events, CancellationToken cancellation)
    {
        foreach (var review in reviews)
        {
            var comments = await ReadAndLinkCommentsAsync(vault, prs[review.PrId], ado, client, runId, events, cancellation);

            if (comments is not null)
                await RememberCommentsAsync(review, SeenComments(review.SeenComments), comments, cancellation);
        }

        if (events.Failed == 0)
            await VaultSettings.SaveAsync(db, vault, CommentsSeededSetting, true, cancellation);

        return events;
    }

    private async Task RaiseReviewCommentsAsync(string vault, CodeReview review, AdoPullRequest pr, AdoSettings ado, IAdoClient client, long? runId, CommentEvents events, CancellationToken cancellation)
    {
        if (await ReviewTasks.OpenTaskIdAsync(db, review.PrId, cancellation) is not null)
        {
            return;
        }

        var comments = await ReadAndLinkCommentsAsync(vault, pr, ado, client, runId, events, cancellation);

        if (comments is null)
        {
            return;
        }

        var seen = SeenComments(review.SeenComments);
        var fresh = comments.Where(comment => IsOtherReviewer(comment, pr, ado.User) && (seen is null ? comment.PublishedAt > review.ReviewedAt : !seen.Contains(comment.Key))).ToList();

        // The comments are remembered as seen only once the event is published (or was before): a failure in the bug lookups or the
        // publish leaves them new, so the next check raises them. The event's key is a hash of the comments it holds, so raising
        // them again after a failed remember publishes nothing twice while the same comments are new; the remember is retried, because
        // a save that still fails after the publish, with more comments arriving before the next check, would raise the earlier ones again.
        var forReview = await WithoutBugCommentsAsync(vault, fresh, client, runId, cancellation);

        if (forReview.Count > 0 && await RaiseCommentsAsync(vault, pr.Id, forReview, cancellation))
            events.Raised++;

        await RememberWithRetriesAsync(review, seen, comments, cancellation);
    }

    private async Task RememberWithRetriesAsync(CodeReview review, List<string>? seen, IReadOnlyList<AdoThreadComment> comments, CancellationToken cancellation)
    {
        for (var attempt = 1; attempt < RememberAttempts; attempt++)
        {
            try
            {
                await RememberCommentsAsync(review, seen, comments, cancellation);

                return;
            }
            catch (DbUpdateException)
            {
                await Task.Delay(RememberRetryDelay, cancellation);
            }
        }

        await RememberCommentsAsync(review, seen, comments, cancellation);
    }

    // Every comment read links its work items, the ones seen before too. A work item it stores is recorded against the run.
    private async Task<IReadOnlyList<AdoThreadComment>?> ReadAndLinkCommentsAsync(string vault, AdoPullRequest pr, AdoSettings ado, IAdoClient client, long? runId, CommentEvents events, CancellationToken cancellation)
    {
        var comments = await ReadCommentsAsync(pr, client, events, cancellation);

        if (comments is not null && runId is not null)
        {
            await linker.LinkAsync(vault, pr.Id, comments, ado, client, runId.Value, cancellation);
        }

        return comments;
    }

    private static async Task<IReadOnlyList<AdoThreadComment>?> ReadCommentsAsync(AdoPullRequest pr, IAdoClient client, CommentEvents events, CancellationToken cancellation)
    {
        try
        {
            return await client.GetPullRequestCommentsAsync(pr.RepoId, pr.Id, cancellation);
        }
        catch (AdoRequestException error) when (!error.IsUnreachable)
        {
            events.Failed++;

            return null;
        }
    }

    private async Task RememberCommentsAsync(CodeReview review, List<string>? seen, IReadOnlyList<AdoThreadComment> comments, CancellationToken cancellation)
    {
        var all = (seen ?? []).Union(comments.Select(comment => comment.Key)).ToList();

        if (seen is not null && all.Count == seen.Count)
            return;

        review.SeenComments = JsonSerializer.Serialize(all);
        await db.SaveChangesAsync(cancellation);
    }

    // A comment about a bug is the bug's (BugReferences): the ADO sync's bug event carries it.
    private async Task<List<AdoThreadComment>> WithoutBugCommentsAsync(string vault, List<AdoThreadComment> comments, IAdoClient client, long? runId, CancellationToken cancellation)
    {
        var aboutBug = new List<bool>();

        foreach (var comment in comments)
            aboutBug.Add(await bugReferences.ReferencesBugAsync(vault, comment.Content, client, runId, cancellation));

        return comments.Where((comment, index) => !aboutBug[index]).ToList();
    }

    // Whether the reviewers' new comments raised the `pr.newComment` event (false: it was raised before).
    private async Task<bool> RaiseCommentsAsync(string vault, int prId, List<AdoThreadComment> fresh, CancellationToken cancellation)
    {
        var threads = fresh.Select(comment => comment.ThreadId).Distinct().Order().ToList();
        var raised = new SyncTriggerRaised(vault, FlowTriggers.PrNewComment, CommentsKey(prId, threads, fresh), new SyncTriggerPayload($"New comments on PR {prId}", "", PrId: prId, Threads: threads, Comments: fresh.Select(CommentOf).ToList()));

        return (await triggers.PublishUnrecordedAsync([raised], cancellation)).Count > 0;
    }

    private static SyncTriggerComment CommentOf(AdoThreadComment comment) => new(comment.ThreadId, comment.CommentId, comment.Author, comment.FilePath, comment.Line, comment.Content);

    // `prId:threads`, and which comments they are: the same thread gets new comments again later, and that is a new event.
    private static string CommentsKey(int prId, List<int> threads, List<AdoThreadComment> fresh)
    {
        var comments = string.Join(",", fresh.Select(comment => comment.Key).Order(StringComparer.Ordinal));
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(comments)));

        return $"{prId}:{string.Join(",", threads)}:{hash[..CommentsKeyLength]}";
    }

    private static List<string>? SeenComments(string? json) => json is null ? null : JsonSerializer.Deserialize<List<string>>(json);

    private static bool IsOtherReviewer(AdoThreadComment comment, AdoPullRequest pr, string user)
    {
        return comment.Author is not null && !Same(comment.Author, user) && (pr.Author is null || !Same(comment.Author, pr.Author));
    }

    private static bool Same(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    private async Task<bool> UnlistAsync(PullRequest pr, string reason, CancellationToken cancellation)
    {
        pr.IsListed = false;
        pr.SyncedAt = DateTime.UtcNow;

        await db.SaveChangesAsync(cancellation);

        if (await db.CodeReviews.AnyAsync(review => review.PrId == pr.Id && review.Status == ReviewStatus.Active, cancellation))
            return await ReviewClosing.CloseAsync(db, pr.Id, reason, Actor, cancellation) is null;
        return false;
    }
}
