using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Reviews;

namespace PowerLoom.AdoIntegration.Features.SyncPullRequests;

// A branch review whose branch got an active PR becomes that PR's review (decision D14): its comments, versions, work item
// links, bugs and review tasks follow the PR, and the branch's row goes. Comment ids (RC-<old>-n) keep the branch's number.
public sealed class BranchReviewMove(PowerLoomDbContext db)
{
    // Order: the PR's row exists before anything points to it, and nothing points to the branch's row when it is deleted.
    public async Task MoveAsync(PullRequest branch, AdoPullRequest pr, AdoPullRequestDetails details, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await UpsertPullRequestAsync(branch.Vault, pr, details, cancellation);
        await MoveRowsAsync(branch.Id, pr.Id, cancellation);
        await MoveWorkItemLinksAsync(branch.Id, pr.Id, cancellation);
        await MoveReviewAsync(branch.Id, pr.Id, cancellation);
        await MoveReviewTasksAsync(branch.Id, pr.Id, cancellation);
        await db.PullRequests.Where(row => row.Id == branch.Id).ExecuteDeleteAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        db.Entry(branch).State = EntityState.Detached;
    }

    // The user had the branch under review, so the PR stays listed while it is active, whoever's it is.
    private async Task UpsertPullRequestAsync(string vault, AdoPullRequest pr, AdoPullRequestDetails details, CancellationToken cancellation)
    {
        var row = await db.PullRequests.SingleOrDefaultAsync(entry => entry.Id == pr.Id, cancellation);

        if (row is null)
        {
            db.PullRequests.Add(row = new PullRequest { Id = pr.Id, Vault = vault });
        }

        PullRequestMirror.Mirror(row, pr, details);
        row.Origin = PullRequestOrigin.User;

        await db.SaveChangesAsync(cancellation);
    }

    private async Task MoveRowsAsync(int from, int to, CancellationToken cancellation)
    {
        await db.ReviewComments.Where(comment => comment.PrId == from).ExecuteUpdateAsync(set => set.SetProperty(comment => comment.PrId, to), cancellation);
        await db.CodeReviewVersions.Where(version => version.PrId == from).ExecuteUpdateAsync(set => set.SetProperty(version => version.PrId, to), cancellation);
        await db.Bugs.Where(bug => bug.PrId == from).ExecuteUpdateAsync(set => set.SetProperty(bug => bug.PrId, (int?)to), cancellation);
    }

    // The PR id is part of these keys: a link the PR has already stays once, and the branch's copy goes with its row (on delete cascade).
    private async Task MoveWorkItemLinksAsync(int from, int to, CancellationToken cancellation)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE pr_comment_work_item AS moved SET pr_id = {to} WHERE pr_id = {from} AND NOT EXISTS (SELECT 1 FROM pr_comment_work_item AS kept WHERE kept.pr_id = {to} AND kept.thread_id = moved.thread_id AND kept.comment_id = moved.comment_id AND kept.work_item_id = moved.work_item_id)", cancellation);
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE pr_refused_work_item AS moved SET pr_id = {to} WHERE pr_id = {from} AND NOT EXISTS (SELECT 1 FROM pr_refused_work_item AS kept WHERE kept.pr_id = {to} AND kept.work_item_id = moved.work_item_id)", cancellation);
    }

    // The PR's own review wins (D14): the branch's review row moves only when the PR has none, otherwise it is dropped.
    private async Task MoveReviewAsync(int from, int to, CancellationToken cancellation)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE code_review SET pr_id = {to} WHERE pr_id = {from} AND NOT EXISTS (SELECT 1 FROM code_review WHERE pr_id = {to})", cancellation);
        await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM code_review WHERE pr_id = {from}", cancellation);
    }

    private async Task MoveReviewTasksAsync(int from, int to, CancellationToken cancellation)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE local_item SET data = jsonb_set(data, '{{prId}}', to_jsonb({to})) WHERE kind = 'review' AND (data->>'prId')::int = {from}", cancellation);
    }
}
