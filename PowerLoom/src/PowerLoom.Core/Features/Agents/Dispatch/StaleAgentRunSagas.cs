using Microsoft.EntityFrameworkCore;
using PowerLoom.Infrastructure.AgentConfig.Models;
using PowerLoom.Infrastructure.Runner;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.Dispatch;

// A run's saga ends with its callback or its timeout (the agent's timeoutMinutes plus the runner's margin). A row older than that
// plus some slack has lost its timeout message: it hides its task from the dispatch until it is deleted, which happens just before
// the task is started again (the new request would otherwise reach the old saga, which ignores it, and leave the task in progress
// without a run).
public static class StaleAgentRunSagas
{
    private static readonly TimeSpan Slack = TimeSpan.FromMinutes(5);

    private const string DeleteSql = $$"""
        DELETE FROM {{WolverineTables.Schema}}.{{WolverineTables.AgentRunSagaTable}} saga
        WHERE saga.id = {0} AND saga.last_modified <= {1}
            AND NOT EXISTS (SELECT 1 FROM local_item item WHERE item.id = saga.id AND item.status::text = 'in-progress')
        """;

    public static DateTime LiveSince(AgentSummary agent, RunnerOptions runner)
    {
        return DateTime.UtcNow - (TimeSpan.FromMinutes(agent.TimeoutMinutes) + runner.TimeoutMargin + Slack);
    }

    public static async Task DeleteAsync(PowerLoomDbContext db, string taskId, DateTime liveSince, ILogger logger, CancellationToken cancellation)
    {
        var deleted = await db.Database.ExecuteSqlRawAsync(DeleteSql, [taskId, liveSince], cancellation);

        if (deleted > 0)
            logger.LogWarning("dispatch: the run saga of {Task} had no news since before {Since:u}; its row is removed so the task can start again", taskId, liveSince);
    }
}
