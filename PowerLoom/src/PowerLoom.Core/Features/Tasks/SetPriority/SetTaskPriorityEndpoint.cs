using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Features.Tasks.SetPriority.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.SetPriority;

// The priority select on an agent task's page (and task_setPriority for chats).
public static class SetTaskPriorityEndpoint
{
    private const string Actor = "human";

    [WolverinePut("/api/tasks/{id}/priority")]
    public static async Task<Results<Ok<PrioritizedTask>, ProblemHttpResult>> Put(string id, SetTaskPriorityRequest request, PowerLoomDbContext db, IMessageBus bus, CancellationToken cancellation)
    {
        var saved = await TaskPrioritySetting.SaveAsync(db, id, request.Priority, cancellation);

        if (saved.Ok)
            await PbiChanges.PublishItemAsync(db, bus, saved.Value.PbiId, id, Actor, cancellation);

        return saved.ToResult();
    }
}
