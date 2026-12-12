using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Common.Extensions;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.AdoIntegration.Features.SyncPullRequests.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Reviews.FixTask;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using System.Data.Common;

namespace PowerLoom.AdoIntegration.Features.SyncPullRequests;

// A task, bug or PBI a pull request comment links is synced into PowerLoom when it is missing and linked to the PR's parent PBI, and which
// comment linked it is recorded, so the review's fix task takes it (user decision 2026-11-24). An item counts when a comment names it
// explicitly (CommentMentions) or it sits under that PBI. The PBI itself is no link. A work item deleted in PowerLoom stays deleted, and
// another vault's is left alone. A PR with no PBI links nothing.
public sealed class CommentWorkItemLinker(PowerLoomDbContext db, ReviewFixPlans plans, WorkItemStore store, LinkedWorkItemFetcher fetcher, ILogger<CommentWorkItemLinker> logger)
{
    // A database failure costs this pull request's links only: they are tried again at the next check.
    public async Task LinkAsync(string vault, int prId, IReadOnlyList<AdoThreadComment> comments, AdoSettings ado, IAdoClient client, long runId, CancellationToken cancellation)
    {
        var tracked = db.ChangeTracker.Entries().Select(entry => entry.Entity).ToHashSet();

        try
        {
            await LinkCommentsAsync(vault, prId, comments, ado, client, runId, cancellation);
        }
        catch (Exception error) when (error is DbUpdateException or DbException)
        {
            ForgetAllBut(tracked);
            logger.LogError(error, "pull-requests {Vault}: the work items linked in the comments of PR {PrId} weren't recorded (RUN-{RunId})", vault, prId, runId);
        }
    }

    private async Task LinkCommentsAsync(string vault, int prId, IReadOnlyList<AdoThreadComment> comments, AdoSettings ado, IAdoClient client, long runId, CancellationToken cancellation)
    {
        var mentions = comments.SelectMany(comment => CommentMentions.In(comment.Content, ado).Select(mention => (Comment: comment, Mention: mention))).ToList();

        if (mentions.Count == 0)
        {
            return;
        }

        var pbi = await PbiOfAsync(vault, prId, cancellation);

        if (pbi is null)
        {
            return;
        }

        var references = mentions.Where(entry => entry.Mention.WorkItemId != pbi).Select(entry => new CommentReference(entry.Comment.ThreadId, entry.Comment.CommentId, entry.Mention.WorkItemId));
        var unlinked = await UnlinkedAsync(prId, references.Distinct().ToList(), cancellation);

        if (unlinked.Count == 0)
        {
            return;
        }

        var wanted = unlinked.WorkItemIds().ToDictionary(id => id, id => mentions.Any(entry => entry.Mention.WorkItemId == id && entry.Mention.IsExplicit));
        var underPbi = (await PbiChildren.DescendantIdsAsync(db, pbi.Value, cancellation)).Append(pbi.Value).ToHashSet();
        var present = await LinkPresentAsync(vault, prId, pbi.Value, unlinked, wanted, underPbi, cancellation);
        var missing = await MissingAsync(wanted.Keys.Except(present).ToList(), cancellation);

        foreach (var item in await fetcher.FetchAsync(prId, wanted.Where(entry => missing.Contains(entry.Key)).ToDictionary(), underPbi, ado, client, cancellation))
        {
            await StoreAsync(vault, prId, pbi.Value, item, unlinked, runId, cancellation);
        }
    }

    private async Task<int?> PbiOfAsync(string vault, int prId, CancellationToken cancellation)
    {
        var pr = await plans.PullRequestAsync(vault, prId, cancellation);

        return pr is null ? null : await plans.PbiAsync(pr, cancellation);
    }

    private async Task<List<CommentReference>> UnlinkedAsync(int prId, List<CommentReference> references, CancellationToken cancellation)
    {
        var ids = references.WorkItemIds();
        var linked = await db.PrCommentWorkItems.AsNoTracking()
            .Where(link => link.PrId == prId && ids.Contains(link.WorkItemId))
            .Select(link => new CommentReference(link.ThreadId, link.CommentId, link.WorkItemId))
            .ToListAsync(cancellation);

        return references.Except(linked).ToList();
    }

    // Records the links to the work items the vault has already and that count; the ids of all it has.
    private async Task<List<int>> LinkPresentAsync(string vault, int prId, int pbiId, List<CommentReference> references, Dictionary<int, bool> wanted, HashSet<int> underPbi, CancellationToken cancellation)
    {
        var ids = wanted.Keys.ToList();
        var present = await db.WorkItems.AsNoTracking()
            .Where(item => item.Vault == vault && ids.Contains(item.AdoId))
            .Select(item => item.AdoId)
            .ToListAsync(cancellation);
        var counted = present.Where(id => wanted[id] || underPbi.Contains(id)).ToHashSet();

        await RecordAsync(prId, pbiId, references.Where(reference => counted.Contains(reference.WorkItemId)), givesParent: false, cancellation);

        return present;
    }

    // The ids to look up: not another vault's, and not deleted in PowerLoom.
    private async Task<HashSet<int>> MissingAsync(List<int> ids, CancellationToken cancellation)
    {
        var elsewhere = await db.WorkItems.AsNoTracking().Where(item => ids.Contains(item.AdoId)).Select(item => item.AdoId).ToListAsync(cancellation);
        var deleted = await db.DeletedPbis.AsNoTracking().Where(row => ids.Contains(row.AdoId)).Select(row => row.AdoId).ToListAsync(cancellation);

        return ids.Except(elsewhere).Except(deleted).ToHashSet();
    }

    // The item and its links are one change: an item stored without its link would lose its place under the PBI.
    private async Task StoreAsync(string vault, int prId, int pbiId, MappedWorkItem item, List<CommentReference> references, long runId, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await store.InsertLinkedAsync(vault, runId, item, pbiId, cancellation);
        await RecordAsync(prId, pbiId, references.Where(reference => reference.WorkItemId == item.AdoId), givesParent: true, cancellation);
        await transaction.CommitAsync(cancellation);
    }

    private async Task RecordAsync(int prId, int pbiId, IEnumerable<CommentReference> references, bool givesParent, CancellationToken cancellation)
    {
        db.PrCommentWorkItems.AddRange(references.Select(reference => new PrCommentWorkItem
        {
            PrId = prId,
            ThreadId = reference.ThreadId,
            CommentId = reference.CommentId,
            WorkItemId = reference.WorkItemId,
            PbiId = pbiId,
            GivesParent = givesParent,
        }));

        await db.SaveChangesAsync(cancellation);
    }

    // What a failed save left in the tracker would be saved again by the check's next save; the check's own rows stay tracked.
    private void ForgetAllBut(HashSet<object> tracked)
    {
        foreach (var entry in db.ChangeTracker.Entries().Where(entry => !tracked.Contains(entry.Entity)).ToList())
        {
            entry.State = EntityState.Detached;
        }
    }
}
