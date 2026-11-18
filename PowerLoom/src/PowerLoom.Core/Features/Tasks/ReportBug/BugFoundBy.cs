using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Tasks.ReportBug.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Tasks.ReportBug;

// What a bug is linked to is read from the task that reports it (user decision 2026-11-11): the task, its run (the one the reporter
// names, else the task's latest), the flow execution the task belongs to (`flow_execution_id`) and, for a review task, the pull
// request (`data.prId`). A task id PowerLoom doesn't know, one of another vault than the bug's, or a run that isn't the task's links
// nothing of that.
public static class BugFoundBy
{
    public static async Task<FoundBy> ReadAsync(PowerLoomDbContext db, string? taskId, long? runId, string vault, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(taskId))
            return FoundBy.Unknown;

        var task = await db.LocalItems.AsNoTracking()
            .Where(item => item.Id == taskId && item.Vault == vault)
            .Select(item => new
            {
                item.Id,
                item.Kind,
                item.Data,
                item.FlowExecutionId,
                RunId = db.AgentRuns.Where(run => run.ItemId == item.Id && (runId == null || run.Id == runId)).OrderByDescending(run => run.Id).Select(run => (long?)run.Id).FirstOrDefault(),
            })
            .SingleOrDefaultAsync(cancellation);

        if (task is null)
            return FoundBy.Unknown;

        var prId = await PullRequestOfAsync(db, task.Kind, task.Data, cancellation);

        return new FoundBy(new BugOrigin(task.Id, task.RunId, prId), task.FlowExecutionId);
    }

    // Only a review task names a pull request, and only one PowerLoom still has can be linked.
    private static async Task<int?> PullRequestOfAsync(PowerLoomDbContext db, string kind, string? data, CancellationToken cancellation)
    {
        var prId = kind == ItemKinds.Review ? ItemData.IntOf(data, "prId") : null;

        return prId is not null && await db.PullRequests.AnyAsync(row => row.Id == prId, cancellation) ? prId : null;
    }
}
