using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Infrastructure.Http;
using Wolverine.Http;

namespace PowerLoom.Features.Agents.RunOutputs;

// What a run commits (plans, builds, estimates, results, reviews, PBI skills, pages ...) reaches the database only here
// (single write API, stage 1). Idempotent per root run and step key: the runner may repeat a step after a failure.
public static class RunOutputsEndpoint
{
    [WolverinePost("/api/runs/{runId}/outputs")]
    public static async Task<Results<Ok<RunOutputsResult>, ProblemHttpResult>> Post(long runId, RunOutputsRequest request, RunOutputsCommit commit, CancellationToken cancellation)
    {
        var committed = await commit.CommitAsync(runId, request, cancellation);

        return committed.ToResult();
    }
}
