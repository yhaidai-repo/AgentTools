using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Coordinator;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Features.Reviews.FixTask.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Reviews.FixTask;

// Where a flow Coordinator's run may start a review's fix task (review_fix; user decision 2026-11-30): for its own running orchestrated
// execution, and only for a review of that execution's PBI (the pull request links it) or work branch (the pull request's source branch).
// Read from stored data, never from what the run says. A refusal says why, for the Coordinator to report.
public sealed class ReviewFixRunScope(PowerLoomDbContext db)
{
    public async Task<Outcome<CoordinatedExecution>> OfRunAsync(long runId, ReviewFixPullRequest pr, CancellationToken cancellation)
    {
        var scope = await CoordinatorScope.OfOrchestratedRunAsync(db, runId, cancellation);

        if (!scope.Ok)
            return scope;

        if (!await BelongsAsync(scope.Value!, pr, cancellation))
            return Outcome<CoordinatedExecution>.Failure(Problem.Forbidden($"Pull request {pr.Id} is no review of this flow execution's PBI or work branch: a Coordinator starts a fix task only for those."));

        return scope;
    }

    private async Task<bool> BelongsAsync(CoordinatedExecution execution, ReviewFixPullRequest pr, CancellationToken cancellation)
    {
        var pbiId = await db.LocalItems.AsNoTracking().Where(item => item.Id == execution.EntryTaskId).Select(item => item.PbiId).SingleOrDefaultAsync(cancellation);

        if (pbiId is null)
            return false;

        var linked = JsonSerializer.Deserialize<List<int>>(pr.WorkItemIds) ?? [];
        var branch = await db.WorkItems.AsNoTracking().Where(row => row.AdoId == pbiId).Select(row => row.WorkBranch).SingleOrDefaultAsync(cancellation);

        return linked.Contains(pbiId.Value) || (branch is not null && ReviewFixNote.BranchName(pr.SourceRef) == branch);
    }
}
