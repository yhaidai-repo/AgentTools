using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Flows.Coordinator;

// The agent-runner's two calls for the Coordinator of an Auto orchestrated flow, each for one of its runs: what waits in its execution
// when the run begins, and its answer to one of those items. Any other run is refused (CoordinatorScope).
public static class CoordinatorEndpoints
{
    [WolverinePost("/api/runs/{runId}/coordinator/open-items")]
    public static async Task<Results<Ok<CoordinatorOpenItems>, ProblemHttpResult>> PostOpenItems(long runId, PowerLoomDbContext db, CancellationToken cancellation)
    {
        var claimed = await CoordinatorClaim.ClaimAsync(db, runId, cancellation);

        return claimed.ToResult();
    }

    [WolverinePost("/api/runs/{runId}/coordinator/resolve")]
    public static async Task<Results<Ok<CoordinatorResolved>, ProblemHttpResult>> PostResolve(long runId, CoordinatorResolveRequest request, CoordinatorResolution resolution, CancellationToken cancellation)
    {
        var resolved = await resolution.ResolveAsync(runId, request, cancellation);

        return resolved.ToResult();
    }
}
