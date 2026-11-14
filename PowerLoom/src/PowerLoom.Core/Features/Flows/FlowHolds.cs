using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Flows;

// A task created for a flow that starts next (New task → Create and run) goes to the agent of the flow's first node, the one the
// flow's start would give it to (FlowExecutions: the saved definition's first start node), and waits blocked until that flow claims it.
public static class FlowHolds
{
    public static async Task<Outcome<FlowHold>> OfAsync(PowerLoomDbContext db, string vault, string flowId, CancellationToken cancellation)
    {
        var flow = await db.Flows.AsNoTracking().Where(row => row.Id == flowId && row.Vault == vault).Select(row => new { row.Name, row.Definition }).SingleOrDefaultAsync(cancellation);

        if (flow is null)
            return Outcome<FlowHold>.Failure(Problem.NotFound($"Flow {flowId} isn't in vault {vault}."));

        var agent = FirstAgentOf(flow.Definition);

        if (agent is null)
            return Outcome<FlowHold>.Failure(Problem.Invalid($"Flow {flow.Name} has no first agent to give the task to (no node with an agent starts with the execution)."));

        return Outcome<FlowHold>.Success(new FlowHold(flowId, flow.Name, agent));
    }

    private static string? FirstAgentOf(string definition)
    {
        var first = FlowGraph.Of(FlowJson.Parse(definition)).StartNodes.FirstOrDefault();

        return string.IsNullOrWhiteSpace(first?.Agent) ? null : first.Agent;
    }
}
