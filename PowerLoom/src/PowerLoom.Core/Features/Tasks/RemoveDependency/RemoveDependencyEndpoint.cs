using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Tasks.RemoveDependency.Models;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.RemoveDependency;

// Remove dependency on a task's page (and task_removeDependency for chats): the task stops waiting for one item. A task of a
// flow execution advances it, so a step that is free now is dispatched at once; any other starts on its agent's next dispatch.
public static class RemoveDependencyEndpoint
{
    private const string Actor = "human";

    [WolverineDelete("/api/tasks/{id}/dependencies/{dependencyId}")]
    public static async Task<Results<Ok<RemovedDependency>, ProblemHttpResult>> Delete(string id, string dependencyId, RemoveDependencyRequest request, PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, AgentConfigReader agents, CancellationToken cancellation)
    {
        var removed = await TaskDependencyRemoval.RemoveAsync(db, request.AdoId, id, dependencyId, cancellation);

        if (!removed.Ok)
            return removed.Problem.ToProblemResult();

        var task = removed.Value;

        await RemainingHolds.RefreshAsync(db, agents, task, cancellation);
        await PbiChanges.PublishItemAsync(db, bus, request.AdoId, id, Actor, cancellation);
        await flows.AdvanceForTaskAsync(task, cancellation);

        // The fresh holds and the flow's advance are written past the tracked entity.
        await db.Entry(task).ReloadAsync(cancellation);

        return TypedResults.Ok(new RemovedDependency(task.Id, TaskDependencyRemoval.DependenciesOf(task), TaskDependencyRemoval.StatusOf(task), TaskDependencyRemoval.HeldReasonsOf(task)));
    }
}
