using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Reviews.FixTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text.Json;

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

    // The work items the PR's comments link that are still to fix (not closed in PowerLoom, not finished in Azure DevOps), by id, each with the
    // open fix task that has it (of any review) and its cost: the capped lengths of its title, description with the repro steps and acceptance
    // criteria, counted by the database.
    public async Task<List<ReviewFixCandidate>> LinkedItemCandidatesAsync(string vault, int prId, CancellationToken cancellation)
    {
        var finished = BugReopening.FinishedStates;
        var rows = await db.WorkItems.AsNoTracking()
            .Where(item => item.Vault == vault && db.PrCommentWorkItems.Any(link => link.PrId == prId && link.WorkItemId == item.AdoId))
            .Where(item => item.PipelineStatus != PipelineStatus.Closed && !finished.Contains(item.AdoState))
            .OrderBy(item => item.AdoId)
            .Select(item => new
            {
                item.AdoId,
                Cost = Math.Min(item.Title.Length, ReviewFixBudget.TextCap) + Math.Min(item.DescriptionMd == null ? 0 : item.DescriptionMd.Length, ReviewFixBudget.TextCap)
                    + Math.Min(item.AcceptanceCriteriaMd == null ? 0 : item.AcceptanceCriteriaMd.Length, ReviewFixBudget.TextCap) + ReviewFixBudget.PerComment,
                HeldBy = db.FixTaskWorkItems.Where(held => held.WorkItemId == item.AdoId && OpenStatuses.Contains(held.Task.Status)).OrderBy(held => held.Task.CreatedAt).Select(held => held.TaskId).FirstOrDefault(),
            })
            .ToListAsync(cancellation);

        return rows.Select(row => new ReviewFixCandidate(ReviewFixItemIds.Of(row.AdoId), row.Cost, row.HeldBy)).ToList();
    }

    // The open fix tasks of this PR, with the ids their notes carry (read from the notes' marker).
    public async Task<IReadOnlyList<OpenFixTask>> OpenTasksAsync(string vault, int prId, CancellationToken cancellation)
    {
        var rows = await db.LocalItems.AsNoTracking()
            .Where(item => item.Kind == ItemKinds.Fix && item.Vault == vault && OpenStatuses.Contains(item.Status) && EF.Functions.Like(item.Body, ReviewFixNote.MarkerLikeOf(prId)))
            .OrderBy(item => item.CreatedAt)
            .Select(item => new { item.Id, item.Body })
            .ToListAsync(cancellation);

        return rows.Select(row => new OpenFixTask(row.Id, ReviewFixNote.IdsIn(row.Body))).ToList();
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
