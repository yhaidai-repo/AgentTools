using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.StopSessionRun.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Runner;
using Wolverine.Http;

namespace PowerLoom.Features.Agents.StopSessionRun;

// Cancel on one agent session's worker run: the runner stops that worker alone; the run keeps what it has, and the run that asked
// carries on and sees the session stopped.
public static class StopSessionRunEndpoint
{
    [WolverinePost("/api/runs/{runId}/stop")]
    public static async Task<Results<Ok<StoppedSessionRun>, ProblemHttpResult>> Post(long runId, IRunnerClient runner, CancellationToken cancellation)
    {
        try
        {
            return await runner.StopSessionAsync(runId, cancellation)
                ? TypedResults.Ok(new StoppedSessionRun(runId))
                : Problem.Conflict($"RUN-{runId} isn't an agent session working now: it already ended.").ToProblemResult();
        }
        catch (HttpRequestException error)
        {
            return new Problem(502, $"The agent-runner didn't answer: {error.Message}").ToProblemResult();
        }
    }
}
