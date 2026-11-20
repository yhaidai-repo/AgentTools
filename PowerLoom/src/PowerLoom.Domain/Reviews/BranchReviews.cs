using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Reviews.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Reviews;

namespace PowerLoom.Domain.Reviews;

// A branch review is a synthetic pull request row with its own code review: no pull request exists, nothing syncs its branch.
// One listed review per origin, repo and branch: asking again finds it, whatever base is asked for. A runner review follows the base
// of the latest ask (the PBI's base may change); a local repo's review keeps the one it was added with.
public static class BranchReviews
{
    public static async Task<BranchReviewFound> FindOrAddAsync(PowerLoomDbContext db, NewBranchReview review, CancellationToken cancellation)
    {
        if (db.Database.CurrentTransaction is not null)
            return await FindOrAddLockedAsync(db, review, cancellation);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);
        var found = await FindOrAddLockedAsync(db, review, cancellation);

        await transaction.CommitAsync(cancellation);

        return found;
    }

    // One find-and-add at a time per origin, repo and branch, until the transaction ends: two asks for the same branch find one row.
    private static async Task<BranchReviewFound> FindOrAddLockedAsync(PowerLoomDbContext db, NewBranchReview review, CancellationToken cancellation)
    {
        var sourceRef = BranchRefs.RefOf(review.Branch);

        await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({$"branch-review:{review.Origin}:{review.Repo.Id}:{sourceRef}"}, 0))", cancellation);

        var existing = await FindAsync(db, review, sourceRef, cancellation);

        if (existing is null)
            return new BranchReviewFound(await AddAsync(db, review, cancellation), true);

        await FollowBaseAsync(db, existing, review, cancellation);

        return new BranchReviewFound(existing.Id, false);
    }

    private static Task<PullRequest?> FindAsync(PowerLoomDbContext db, NewBranchReview review, string sourceRef, CancellationToken cancellation)
    {
        return db.PullRequests.Where(row => row.Origin == review.Origin && row.IsListed && row.RepoId == review.Repo.Id && row.SourceRef == sourceRef).FirstOrDefaultAsync(cancellation);
    }

    private static async Task FollowBaseAsync(PowerLoomDbContext db, PullRequest existing, NewBranchReview review, CancellationToken cancellation)
    {
        if (review.Origin != PullRequestOrigin.Runner)
            return;

        existing.TargetRef = BranchRefs.RefOf(review.Base);
        existing.TargetCommit = review.BaseHead;
        await db.SaveChangesAsync(cancellation);
    }

    private static async Task<int> AddAsync(PowerLoomDbContext db, NewBranchReview review, CancellationToken cancellation)
    {
        var id = await db.Database.SqlQueryRaw<int>("select nextval('local_pr_id')::int as \"Value\"").SingleAsync(cancellation);

        // The agents clone the repo at its default branch: one the checkout has, when the repo has none yet.
        review.Repo.DefaultBranch ??= review.Base;
        db.PullRequests.Add(RowOf(id, review));
        db.CodeReviews.Add(new CodeReview { PrId = id });
        await db.SaveChangesAsync(cancellation);

        return id;
    }

    private static PullRequest RowOf(int id, NewBranchReview review)
    {
        return new PullRequest
        {
            Id = id, Vault = review.Vault, Origin = review.Origin, RepoId = review.Repo.Id, RepoName = review.Repo.Name, Title = $"Branch {review.Branch}",
            SourceRef = BranchRefs.RefOf(review.Branch), TargetRef = BranchRefs.RefOf(review.Base), SourceCommit = review.BranchHead, TargetCommit = review.BaseHead,
            Iteration = 1, IsDraft = false, WorkItemIds = JsonSerializer.Serialize(review.Pbis), Url = "", IsListed = true, SyncedAt = DateTime.UtcNow,
        };
    }
}
