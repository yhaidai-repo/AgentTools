using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.AgentRun;

// The backstop for a runner job that failed and could not end its task itself: the task would stay in progress with no run. It
// is ended as a failed attempt; a task the runner already ended is left alone.
public static class FailedRunEnding
{
    private const int MaxFailuresOfUnknownAgent = 1;

    public static async Task EndAsync(PowerLoomDbContext db, AgentConfigReader agents, string taskId, string agentId, string? error, ILogger logger, CancellationToken cancellation)
    {
        var agent = await agents.ReadAsync(agentId, cancellation);
        var reason = error ?? "the runner failed before it ended the task";
        var ended = await TaskEnding.EndAsync(db, taskId, TaskEndKind.Failed, reason, agent?.MaxFailures ?? MaxFailuresOfUnknownAgent, null, cancellation);

        if (ended is { Applied: true })
        {
            logger.LogWarning("run {Task}: the runner failed and left it in progress; counted as a failed attempt: {Reason}", taskId, reason);
        }
    }
}
