using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Reviews.FixTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Reviews.FixTask;

// What a review's fix task lists, read from the database right now.
public sealed class ReviewFixPlans(PowerLoomDbContext db)
{
    private static readonly ReviewCommentStatus[] ToFix = [ReviewCommentStatus.Open, ReviewCommentStatus.Answered];
    private static readonly ItemStatus[] OpenStatuses = [ItemStatus.Open, ItemStatus.InProgress, ItemStatus.Blocked];

    // What a linked work item may be, best first: the fix is work on a PBI; a bug or a task a PR links only when no PBI is.
    private static readonly string[] Preference = ["Product Backlog Item", "Bug"];

    public Task<ReviewFixPullRequest?> PullRequestAsync(string vault, int prId, CancellationToken cancellation)
    {
        return db.PullRequests.AsNoTracking()
            .Where(row => row.Id == prId && row.Vault == vault)
            .Select(row => new ReviewFixPullRequest(row.Id, row.Vault, row.Title, row.RepoName, row.SourceRef, row.TargetRef, row.WorkItemIds))
            .SingleOrDefaultAsync(cancellation);
    }

    // The comments still to fix (open or answered; withdrawn, fixed and outdated ones are left out), in file and line order, each with only what the
    // budget needs: its id and its cost, the capped lengths of its issue and answer counted by the database, so no text is loaded here.
    public Task<List<ReviewFixCandidate>> CandidatesAsync(int prId, CancellationToken cancellation)
    {
        return db.ReviewComments.AsNoTracking()
            .Where(comment => comment.PrId == prId && ToFix.Contains(comment.Status))
            .OrderBy(comment => comment.FilePath).ThenBy(comment => comment.StartLine).ThenBy(comment => comment.Id)
            .Select(comment => new ReviewFixCandidate(comment.Id, Math.Min(comment.BodyMd.Length, ReviewFixBudget.TextCap) + Math.Min(comment.AnswerMd == null ? 0 : comment.AnswerMd.Length, ReviewFixBudget.TextCap) + ReviewFixBudget.PerComment))
            .ToListAsync(cancellation);
    }

    // The open fix tasks of this PR, with the comments their notes carry (read from the notes' marker).
    public async Task<IReadOnlyList<OpenFixTask>> OpenTasksAsync(string vault, int prId, CancellationToken cancellation)
    {
        var rows = await db.LocalItems.AsNoTracking()
            .Where(item => item.Kind == ItemKinds.Fix && item.Vault == vault && OpenStatuses.Contains(item.Status) && EF.Functions.Like(item.Body, ReviewFixNote.MarkerLikeOf(prId)))
            .OrderBy(item => item.CreatedAt)
            .Select(item => new { item.Id, item.Body })
            .ToListAsync(cancellation);

        return rows.Select(row => new OpenFixTask(row.Id, ReviewFixNote.CommentIdsIn(row.Body))).ToList();
    }

    // The PBI the fix belongs to, among the work items the PR links that PowerLoom has in this vault: a PBI first (in the order the PR lists
    // them), else a bug, else any other; null when it links none.
    public async Task<int?> PbiAsync(ReviewFixPullRequest pr, CancellationToken cancellation)
    {
        var linked = JsonSerializer.Deserialize<List<int>>(pr.WorkItemIds) ?? [];
        var found = await db.WorkItems.AsNoTracking().Where(item => item.Vault == pr.Vault && linked.Contains(item.AdoId)).Select(item => new { item.AdoId, item.Type }).ToListAsync(cancellation);

        return found.OrderBy(item => Rank(item.Type)).ThenBy(item => linked.IndexOf(item.AdoId)).Select(item => (int?)item.AdoId).FirstOrDefault();
    }

    private static int Rank(string type) => Array.IndexOf(Preference, type) is var index and >= 0 ? index : Preference.Length;
}
