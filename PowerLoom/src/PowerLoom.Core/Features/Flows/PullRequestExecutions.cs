using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Reviews;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Flows;

// The executions of one flow that are still reviewing one pull request: they hold a review task of it.
public static class PullRequestExecutions
{
    public static Task<ActiveFlowExecution?> ActiveOfFlowAsync(PowerLoomDbContext db, string flowId, int prId, CancellationToken cancellation)
    {
        var reviewTasks = ReviewTasks.Of(db, prId);

        return db.FlowExecutions.AsNoTracking()
            .Where(execution => execution.FlowId == flowId && !FlowStatuses.Finished.Contains(execution.Status))
            .Where(execution => reviewTasks.Any(task => task.Id == execution.ItemId))
            .OrderBy(execution => execution.StartedAt)
            .ThenBy(execution => execution.Id)
            .Select(execution => new ActiveFlowExecution(execution.Id, execution.Flow.Name, execution.TargetPbiId, execution.ItemId))
            .FirstOrDefaultAsync(cancellation);
    }
}
