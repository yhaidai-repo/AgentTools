using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Tasks;
using PowerLoom.Persistence;
using Wolverine;

namespace PowerLoom.Features.Agents.RunOutputs;

// After a run's step is committed: a person's task that asks for repos, skills or a branch the step's PBIs now have closes, and its flow
// goes on (KI-061: a refinement run wrote the repos, then handed the same repos to a person). The step is committed already, so a failure
// here is logged and doesn't fail it; the next save of the PBI's settings closes the task.
public sealed class SatisfiedTasksAfterCommit(PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, ILogger<SatisfiedTasksAfterCommit> logger)
{
    public async Task CloseMetAsync(IReadOnlyCollection<int> adoIds, CancellationToken cancellation)
    {
        foreach (var adoId in adoIds)
        {
            await CloseMetOfAsync(adoId, cancellation);
        }
    }

    private async Task CloseMetOfAsync(int adoId, CancellationToken cancellation)
    {
        try
        {
            await SatisfiedTasks.CloseMetAsync(db, bus, flows, adoId, cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogError(error, "PBI-{AdoId}: closing the tasks its committed settings meet failed", adoId);
        }
    }
}
