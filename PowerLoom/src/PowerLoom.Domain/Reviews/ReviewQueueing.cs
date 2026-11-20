using PowerLoom.Persistence.Reviews;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Reviews;

// The user starts every review (user decision 2026-10-02): a review task for the PR's current commit, unless one is
// already open; a closed review is reopened. It goes to the pool (`agent:*`) like every other task. The PR sync queues none
// (user decision 2026-11-11): it raises `pr.assigned` and `pr.newComment` for the flows.
public static class ReviewQueueing
{
    public const string ReviewerCommentsTrigger = "reviewer-comments";

    private const int TitleMax = 120;

    public static async Task<Outcome<string>> QueueAsync(PowerLoomDbContext db, int prId, CancellationToken cancellation)
    {
        var open = await ReviewTasks.OpenTaskIdAsync(db, prId, cancellation);

        if (open is not null)
            return Outcome<string>.Failure(Problem.Conflict($"{open} is already queued for this pull request."));

        return await CreateTaskAsync(db, prId, new { prId }, cancellation);
    }

    // The user's queue: the stored pull request is brought up to Azure DevOps' current head first (it may lag the sync); an
    // unreachable ADO doesn't stop the review, it queues on the stored commit and the note says so.
    public static async Task<Outcome<QueuedReview>> QueueAtCurrentHeadAsync(PowerLoomDbContext db, IPullRequestHeads heads, int prId, CancellationToken cancellation)
    {
        var open = await ReviewTasks.OpenTaskIdAsync(db, prId, cancellation);

        if (open is not null)
            return Outcome<QueuedReview>.Failure(Problem.Conflict($"{open} is already queued for this pull request."));

        var check = await heads.RefreshAsync(prId, cancellation);

        if (check.Refusal is not null)
            return Outcome<QueuedReview>.Failure(Problem.Conflict(check.Refusal));

        var queued = await CreateTaskAsync(db, prId, new { prId }, cancellation);

        return queued.Ok ? Outcome<QueuedReview>.Success(new QueuedReview(queued.Value, check.Note)) : Outcome<QueuedReview>.Failure(queued.Problem);
    }

    // What a flow started by a pull request trigger runs for (the flow's start node takes the task over): a review task made
    // whether or not one is open (each flow listening to the trigger gets its own); `threads`: the ADO threads with new comments,
    // which Better Review weighs first.
    public static Task<Outcome<string>> CreateForFlowAsync(PowerLoomDbContext db, int prId, IReadOnlyList<int>? threads, CancellationToken cancellation)
    {
        return CreateTaskAsync(db, prId, threads is null ? new { prId } : ReviewerCommentsSubject(prId, threads), cancellation);
    }

    private static object ReviewerCommentsSubject(int prId, IReadOnlyList<int> threads) => new { prId, trigger = ReviewerCommentsTrigger, threads };

    private static async Task<Outcome<string>> CreateTaskAsync(PowerLoomDbContext db, int prId, object subject, CancellationToken cancellation)
    {
        var pr = await db.PullRequests.AsNoTracking().Where(row => row.Id == prId).Select(row => new { row.Vault, row.SourceCommit, row.Title, row.Origin }).SingleOrDefaultAsync(cancellation);

        if (pr is null)
            return Outcome<string>.Failure(Problem.NotFound("Unknown pull request."));

        // The review agent reads the branch from Azure DevOps; a branch only on the PC can be tested, not reviewed.
        if (pr.Origin == PullRequestOrigin.Pc)
            return Outcome<string>.Failure(Problem.Conflict("the branch is only on this PC: push it, code review reads it from Azure DevOps."));

        var id = await ItemIds.NextScopedAsync(db, $"CR-{prId}-", cancellation);
        var title = $"Review PR {prId}: {pr.Title}";

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Review, Title = title[..Math.Min(title.Length, TitleMax)], Status = ItemStatus.Open, Assignee = AgentStages.AnyAgent, Data = Data(subject, pr.SourceCommit), Vault = pr.Vault, HeldBy = "[]" });

        await db.SaveChangesAsync(cancellation);
        await db.CodeReviews.Where(review => review.PrId == prId).ExecuteUpdateAsync(set => set.SetProperty(review => review.Status, ReviewStatus.Active).SetProperty(review => review.ClosedReason, (string?)null).SetProperty(review => review.UpdatedAt, DateTime.UtcNow), cancellation);

        return Outcome<string>.Success(id);
    }

    // The subject's fields and the commit the task was queued for.
    private static string Data(object subject, string commit)
    {
        var data = JsonSerializer.SerializeToNode(subject)!.AsObject();

        data["commit"] = commit;

        return data.ToJsonString();
    }
}
