using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Agents.AgentRun;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Tasks.RecoverInterrupted.Models;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Persistence;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.RecoverInterrupted;

// The agent-runner's start (single write API, stage 2): the runs it left running fail, their tasks go back to open. Repeating it
// finds nothing left to recover. The PBI's status follows from the runs' own end, as it did when the runner wrote these.
// The recovery removes the saga rows of the tasks it reopens, and with them the re-dispatch their callback would have made, so the
// agents of the reopened tasks (and of the ones whose stale reason was cleared) are dispatched here: a daily agent's task would
// otherwise wait for its next pick-up.
public static class RecoverInterruptedEndpoint
{
    [WolverinePost("/api/tasks/recover-interrupted")]
    public static async Task<Ok<RecoveredInterrupted>> Post(RecoverInterruptedRequest request, PowerLoomDbContext db, AgentConfigReader agents, IMessageBus bus, CancellationToken cancellation)
    {
        var recovered = await InterruptedRecovery.RecoverAsync(db, request.LiveTaskIds, cancellation);

        await DispatchAgentsAsync(recovered, agents, bus, cancellation);

        return TypedResults.Ok(new RecoveredInterrupted(recovered.FailedRunIds, recovered.Tasks.Select(task => task.Id).ToList()));
    }

    private static async Task DispatchAgentsAsync(RecoveredRuns recovered, AgentConfigReader agents, IMessageBus bus, CancellationToken cancellation)
    {
        var agentIds = new HashSet<string>();

        foreach (var task in recovered.Tasks.Concat(recovered.Cleared))
        {
            agentIds.UnionWith(await TaskAssigneeAgents.OfAsync(task, agents, cancellation));
        }

        foreach (var agentId in agentIds)
        {
            await bus.ScheduleAsync(new DispatchAgent(agentId), AgentRunSaga.RedispatchDelay);
        }
    }
}
