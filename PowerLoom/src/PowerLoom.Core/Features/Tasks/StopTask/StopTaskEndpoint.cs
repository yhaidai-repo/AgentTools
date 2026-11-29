using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Features.Tasks.StopTask.Models;
using PowerLoom.Infrastructure.Http;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.StopTask;

// Stop on a running run (user decision 2026-10-26); TaskStops does it, and a flow's Cancel shares it.
public static class StopTaskEndpoint
{
    [WolverinePost("/api/tasks/{id}/stop")]
    public static async Task<Results<Ok<StoppedTask>, ProblemHttpResult>> Post(string id, [NotBody] TaskStops stops, CancellationToken cancellation)
    {
        return (await stops.StopAsync(id, cancellation)).ToResult();
    }
}
