using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.Dispatch.Models;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.AgentConfig.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Agents.Dispatch;

// Agents page → Run now: the same dispatch the schedule does, right away. It says why nothing would start instead of
// answering "dispatched" for nothing (user request 2026-10-25): a disabled agent, agents paused, its provider's usage limit, no open task of its types.
public static class RunAgentEndpoint
{
    [WolverinePost("/api/agents/{agentId}/run")]
    public static async Task<Results<Accepted<DispatchedAgent>, ProblemHttpResult>> Post(string agentId, [FromQuery] string? taskId, [FromServices] AgentConfigReader agents, [FromServices] PowerLoomDbContext db, [FromServices] IMessageBus bus, CancellationToken cancellation)
    {
        var agent = await agents.ReadAsync(agentId, cancellation);

        if (agent is null)
            return Problem.NotFound($"Agent \"{agentId}\" is not configured.").ToProblemResult();

        var refusal = await RefusalAsync(agents, agent, cancellation);

        if (refusal is not null)
            return Problem.Conflict(refusal).ToProblemResult();

        var open = await OpenCountAsync(db, agent, taskId, cancellation);

        if (open > 0)
            await bus.PublishAsync(new DispatchAgent(agentId, Explicit: true, TaskId: taskId));

        return TypedResults.Accepted((string?)null, new DispatchedAgent(agentId, open, taskId is null ? MessageOf(agent, open) : MessageOfTask(agent, taskId, open)));
    }

    // Run now checks every open task the agent takes; Start on one task checks only that one.
    private static async Task<int> OpenCountAsync(PowerLoomDbContext db, AgentSummary agent, string? taskId, CancellationToken cancellation)
    {
        if (taskId is null)
            return await OpenAgentTasks.CountAsync(db, agent.Id, agent.Handles, explicitRun: true, cancellation);

        return await OpenAgentTasks.FindAsync(db, agent.Id, agent.Handles, taskId, cancellation) is null ? 0 : 1;
    }

    private static async Task<string?> RefusalAsync(AgentConfigReader agents, AgentSummary agent, CancellationToken cancellation)
    {
        if (!agent.Enabled)
            return $"{agent.Label} is disabled: switch on Enabled on its Config page, then Run now.";

        var global = await agents.GlobalAsync(cancellation);

        if (global.LimitOf(agent.Provider, DateTimeOffset.UtcNow) is { } limit)
            return $"{limit.Reason}. Run now works again then, or resume agents on the Agents page; the agent's open tasks wait, and agents on other providers are not held.";

        if (!global.IsPaused(DateTimeOffset.UtcNow))
            return null;

        return global.PausedUntil is { } until && !global.Paused
            ? $"Agents are paused until {until:yyyy-MM-dd HH:mm} UTC: Run now works again then, or resume agents on the Agents page."
            : "Agents are paused: resume them on the Agents page, then Run now.";
    }

    // Start on one task: only it is checked and started, the agent's other open tasks stay as they are.
    private static string MessageOfTask(AgentSummary agent, string taskId, int openTasks)
    {
        return openTasks == 0
            ? $"Nothing to run: {taskId} is not an open task {agent.Label} takes."
            : $"{agent.Label}: starting {taskId} now if it is valid; otherwise it keeps its reasons on its page.";
    }

    private static string MessageOf(AgentSummary agent, int openTasks)
    {
        if (openTasks == 0)
            return $"Nothing to run: {agent.Label} has no open task of the types it takes ({string.Join(", ", agent.Handles)}).";

        return $"{agent.Label}: checking {openTasks} open task(s); valid ones start now, the others keep their reasons on their pages.";
    }
}
