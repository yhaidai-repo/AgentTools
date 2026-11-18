using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Features.Agents.ToolCalls.Models;
using PowerLoom.Infrastructure.Http;
using Wolverine.Http;

namespace PowerLoom.Features.Agents.ToolCalls;

// The runner's one write of a run's tool calls (outcomes only, in one batch when the run's agent ended); MCP's tool_calls and the Tools tab read them.
public static class ToolCallsEndpoints
{
    [WolverinePut("/api/agent-runs/{runId}/tool-calls")]
    public static async Task<Results<Ok<ToolCallsSaved>, ProblemHttpResult>> Put(long runId, SaveToolCallsRequest request, RunToolCallStore store, CancellationToken cancellation)
    {
        var saved = await store.ReplaceAsync(runId, request, cancellation);

        return saved.ToResult();
    }
}
