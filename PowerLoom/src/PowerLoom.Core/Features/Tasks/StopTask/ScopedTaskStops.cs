using PowerLoom.Contracts;
using PowerLoom.Features.Tasks.StopTask.Models;

namespace PowerLoom.Features.Tasks.StopTask;

// A task's stop (TaskStops) in a scope of its own: several can then be in flight at once, which one scope's database context can't
// serve. A singleton, so that a flow's Cancel can take it into its own scoped service.
public sealed class ScopedTaskStops(IServiceScopeFactory scopes)
{
    public async Task<Outcome<StoppedTask>> StopAsync(string id, CancellationToken cancellation)
    {
        await using var scope = scopes.CreateAsyncScope();

        return await scope.ServiceProvider.GetRequiredService<TaskStops>().StopAsync(id, cancellation);
    }
}
