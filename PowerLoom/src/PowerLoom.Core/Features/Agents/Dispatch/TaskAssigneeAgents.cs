using PowerLoom.Domain.Pbis;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Agents.Dispatch;

public static class TaskAssigneeAgents
{
    // The task's current assignee, not this saga's agent: a flow may have reassigned the task meanwhile. A task for any agent of its
    // kind goes to the agents that handle the kind.
    public static async Task<IEnumerable<string>> OfAsync(LocalItem task, AgentConfigReader agents, CancellationToken cancellation)
    {
        var agentId = AgentStages.AgentIdOf(task.Assignee);

        if (agentId is null)
        {
            return [];
        }

        if (agentId != AgentStages.AnyAgentId)
        {
            return [agentId];
        }

        return (await agents.ListAsync(cancellation)).Where(agent => agent.Handles.Contains(task.Kind)).Select(agent => agent.Id);
    }
}
