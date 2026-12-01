using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Reviews.FixTask.Models;
using PowerLoom.Features.Tasks.CreateTask;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Reviews.FixTask;

// One task for all of a review's open comments (user decision 2026-11-14) and the open work items its comments link (user decision 2026-11-24),
// made by the user and never by itself: a `fix` task on the PR's PBI whose note names the PR's source branch and the ids (the run's <fix-task>
// block lists each in full). Comments and work items an open fix task has already are left out; with none left nothing is made. The check and the
// creation are one step under an advisory lock on the vault (the transaction's), so two calls at once make one task and the second finds the first
// one's, also when two reviews link the same work item. The task goes through TaskCreation like any new task. A task takes what fits
// ReviewFixBudget (comments in file and line order, then work items by id); the others stay open and a call after it takes the next ones.
// A flow Coordinator's call (its run) makes the task a worker task of its execution, for a review of the execution's PBI or work branch only
// (ReviewFixRunScope): the Coordinator's task is its parent, so the Coordinator waits for it and reads its result like any worker's. It is pinned to the agent of the flow's node that handles fix tasks (never for any agent) and
// made by the Coordinator's run, not by the user.
public sealed class ReviewFixTasks(PowerLoomDbContext db, TaskCreation creation, ReviewFixPlans plans, ReviewFixRunScope runScope)
{
    private const int TitleMax = TaskCreation.TitleMax;

    public Task<Outcome<ReviewFixResult>> CreateAsync(string vault, int prId, CancellationToken cancellation) => CreateAsync(vault, prId, null, cancellation);

    public async Task<Outcome<ReviewFixResult>> CreateAsync(string vault, int prId, long? runId, CancellationToken cancellation)
    {
        var pr = await plans.PullRequestAsync(vault, prId, cancellation);

        if (pr is null)
            return Outcome<ReviewFixResult>.Failure(Problem.NotFound($"Pull request {prId} isn't a pull request of vault {vault}."));

        var execution = runId is null ? null : await runScope.OfRunAsync(runId.Value, pr, cancellation);

        if (execution is { Ok: false })
            return Outcome<ReviewFixResult>.Failure(execution.Problem!);

        var target = execution?.Value;

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({$"review-fix:{vault}"}, 0))", cancellation);

        var made = await CreateLockedAsync(pr, target, cancellation);

        if (made.Ok)
            await transaction.CommitAsync(cancellation);

        return made;
    }

    private async Task<Outcome<ReviewFixResult>> CreateLockedAsync(ReviewFixPullRequest pr, ReviewFixRunTarget? target, CancellationToken cancellation)
    {
        var pbi = await plans.PbiAsync(pr, cancellation);

        if (pbi is null)
            return Outcome<ReviewFixResult>.Failure(Problem.Invalid($"Pull request {pr.Id} links no PBI that PowerLoom has in {pr.Vault}: a fix task belongs to one."));

        var selection = await SelectAsync(pr, cancellation);

        if (selection.Ids.Count == 0)
        {
            return Outcome<ReviewFixResult>.Failure(Problem.Conflict(NothingToTake(pr, selection)));
        }

        var comments = selection.Ids.Where(id => !ReviewFixItemIds.IsWorkItem(id)).ToList();
        var workItems = selection.Ids.Where(ReviewFixItemIds.IsWorkItem).Select(ReviewFixItemIds.NumberOf).ToList();
        var task = new NewTask(pr.Vault, ItemKinds.Fix, TitleOf(pr, comments.Count, workItems.Count), ReviewFixNote.Build(pr, selection.Ids), pbi, [], CreatedBy: target is null ? ItemData.CreatedByUser : ItemData.CreatedByAgent, PinnedAgent: target?.AgentId);
        var created = await creation.CreateAsync(task, cancellation);

        if (!created.Ok)
            return Outcome<ReviewFixResult>.Failure(created.Problem!);

        await HoldAsync(created.Value.Id, workItems, cancellation);
        await AttachAsync(created.Value.Id, target, cancellation);

        return Outcome<ReviewFixResult>.Success(new ReviewFixResult(created.Value.Id, pbi.Value, ReviewFixNote.BranchName(pr.SourceRef), comments, workItems, selection.Skipped, selection.LeftOut));
    }

    // The Coordinator's task: a worker task of its execution, under the Coordinator's own task, made by that run.
    private async Task AttachAsync(string taskId, ReviewFixRunTarget? target, CancellationToken cancellation)
    {
        if (target is null)
            return;

        var task = await db.LocalItems.SingleAsync(item => item.Id == taskId, cancellation);

        task.ParentId = target.Execution.EntryTaskId;
        task.FlowExecutionId = target.Execution.ExecutionId;
        task.CreatedByRun = target.RunId;
        await db.SaveChangesAsync(cancellation);
    }

    private async Task HoldAsync(string taskId, List<int> workItems, CancellationToken cancellation)
    {
        db.FixTaskWorkItems.AddRange(workItems.Select(id => new FixTaskWorkItem { TaskId = taskId, WorkItemId = id }));

        await db.SaveChangesAsync(cancellation);
    }

    private async Task<ReviewFixSelection> SelectAsync(ReviewFixPullRequest pr, CancellationToken cancellation)
    {
        var workItems = await plans.LinkedItemCandidatesAsync(pr.Vault, pr.Id, cancellation);
        List<ReviewFixCandidate> open = [.. await plans.CandidatesAsync(pr.Id, cancellation), .. workItems];
        var inNotes = (await plans.OpenTasksAsync(pr.Vault, pr.Id, cancellation)).SelectMany(task => task.Ids.Select(id => (Id: id, Task: task.Id)));
        var held = inNotes.Concat(workItems.Where(item => item.HeldBy is not null).Select(item => (item.Id, Task: item.HeldBy!))).GroupBy(entry => entry.Id).ToDictionary(group => group.Key, group => group.First().Task);

        var taken = ReviewFixBudget.Take(open.Where(comment => !held.ContainsKey(comment.Id)).ToList());

        return new ReviewFixSelection(
            taken.Taken.Select(candidate => candidate.Id).ToList(),
            open.Where(comment => held.ContainsKey(comment.Id)).Select(comment => new ReviewFixSkipped(comment.Id, held[comment.Id])).ToList(),
            taken.LeftOut.Select(candidate => candidate.Id).ToList());
    }

    private static string NothingToTake(ReviewFixPullRequest pr, ReviewFixSelection selection)
    {
        if (selection.Skipped.Count == 0)
        {
            return $"Pull request {pr.Id} has no open comments to fix and no open work items linked in its comments.";
        }

        var workItems = selection.Skipped.Any(skipped => ReviewFixItemIds.IsWorkItem(skipped.Id)) ? " and linked work item" : "";
        var tasks = string.Join(", ", selection.Skipped.Select(skipped => skipped.TaskId).Distinct());

        return $"Every open comment{workItems} of pull request {pr.Id} is in an open fix task already ({tasks}).";
    }

    private static string TitleOf(ReviewFixPullRequest pr, int comments, int workItems)
    {
        var counted = new[] { Counted(comments, "review comment"), Counted(workItems, "linked work item") }.OfType<string>();
        var title = $"Fix {string.Join(" and ", counted)} of PR {pr.Id}: {pr.Title}";

        return title.Length > TitleMax ? $"{title[..(TitleMax - 1)]}…" : title;
    }

    private static string? Counted(int count, string name) => count == 0 ? null : $"{count} {name}{(count == 1 ? "" : "s")}";
}
