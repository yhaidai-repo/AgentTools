using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Reviews.FixTask.Models;
using PowerLoom.Features.Tasks.CreateTask;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Reviews.FixTask;

// One task for all of a review's open comments (user decision 2026-11-14), made by the user and never by itself: a `fix` task on the PR's
// PBI whose note names the PR's source branch and the comment ids (the run's <fix-task> block lists each comment in full). Comments an open fix task
// of the review has already are left out; with none left nothing is made. The check and the creation are one step under an advisory lock on the review
// (the transaction's), so two calls at once make one task and the second finds the first one's. The task goes through TaskCreation like
// any new task. A task takes the comments that fit ReviewFixBudget (in file and line order); the others stay open and a call after it takes the next ones.
public sealed class ReviewFixTasks(PowerLoomDbContext db, TaskCreation creation, ReviewFixPlans plans)
{
    private const int TitleMax = TaskCreation.TitleMax;

    public async Task<Outcome<ReviewFixResult>> CreateAsync(string vault, int prId, CancellationToken cancellation)
    {
        var pr = await plans.PullRequestAsync(vault, prId, cancellation);

        if (pr is null)
            return Outcome<ReviewFixResult>.Failure(Problem.NotFound($"Pull request {prId} isn't a pull request of vault {vault}."));

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({$"review-fix:{vault}:{prId}"}, 0))", cancellation);

        var made = await CreateLockedAsync(pr, cancellation);

        if (made.Ok)
            await transaction.CommitAsync(cancellation);

        return made;
    }

    private async Task<Outcome<ReviewFixResult>> CreateLockedAsync(ReviewFixPullRequest pr, CancellationToken cancellation)
    {
        var pbi = await plans.PbiAsync(pr, cancellation);

        if (pbi is null)
            return Outcome<ReviewFixResult>.Failure(Problem.Invalid($"Pull request {pr.Id} links no PBI that PowerLoom has in {pr.Vault}: a fix task belongs to one."));

        var selection = await SelectAsync(pr, cancellation);

        if (selection.Comments.Count == 0)
            return Outcome<ReviewFixResult>.Failure(Problem.Conflict(NothingToTake(pr, selection)));

        var task = new NewTask(pr.Vault, ItemKinds.Fix, TitleOf(pr, selection.Comments.Count), ReviewFixNote.Build(pr, selection.Comments), pbi, []);
        var created = await creation.CreateAsync(task, cancellation);

        if (!created.Ok)
            return Outcome<ReviewFixResult>.Failure(created.Problem!);

        return Outcome<ReviewFixResult>.Success(new ReviewFixResult(created.Value.Id, pbi.Value, ReviewFixNote.BranchName(pr.SourceRef), selection.Comments, selection.Skipped, selection.LeftOut));
    }

    private async Task<ReviewFixSelection> SelectAsync(ReviewFixPullRequest pr, CancellationToken cancellation)
    {
        var open = await plans.CandidatesAsync(pr.Id, cancellation);
        var held = (await plans.OpenTasksAsync(pr.Vault, pr.Id, cancellation)).SelectMany(task => task.CommentIds.Select(id => (Id: id, Task: task.Id))).GroupBy(entry => entry.Id).ToDictionary(group => group.Key, group => group.First().Task);

        var taken = ReviewFixBudget.Take(open.Where(comment => !held.ContainsKey(comment.Id)).ToList());

        return new ReviewFixSelection(
            taken.Taken.Select(candidate => candidate.Id).ToList(),
            open.Where(comment => held.ContainsKey(comment.Id)).Select(comment => new ReviewFixSkipped(comment.Id, held[comment.Id])).ToList(),
            taken.LeftOut.Select(candidate => candidate.Id).ToList());
    }

    private static string NothingToTake(ReviewFixPullRequest pr, ReviewFixSelection selection)
    {
        return selection.Skipped.Count == 0
            ? $"Pull request {pr.Id} has no open comments to fix."
            : $"Every open comment of pull request {pr.Id} is in an open fix task already ({string.Join(", ", selection.Skipped.Select(skipped => skipped.TaskId).Distinct())}).";
    }

    private static string TitleOf(ReviewFixPullRequest pr, int count)
    {
        var title = $"Fix {count} review comment{(count == 1 ? "" : "s")} of PR {pr.Id}: {pr.Title}";

        return title.Length > TitleMax ? $"{title[..(TitleMax - 1)]}…" : title;
    }
}
