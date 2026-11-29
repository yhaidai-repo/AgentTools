using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Tasks.StopTask.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Runner;
using PowerLoom.Persistence;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.StopTask;

// Stop on a running run (user decision 2026-10-26): the runner ends the agent at once; the run keeps what it has (its
// result, or its last words as a partial one) and its task is blocked until the user Re-runs it. The saga ends with the
// run's callback as for any other run. A task in progress that the runner doesn't run is freed here (OrphanedTaskStop), a
// queued start included; while the runner doesn't answer, only one without a run saga is, since another may well be running.
public static class StopTaskEndpoint
{
    [WolverinePost("/api/tasks/{id}/stop")]
    public static async Task<Results<Ok<StoppedTask>, ProblemHttpResult>> Post(string id, IRunnerClient runner, PowerLoomDbContext db, IMessageBus bus, [NotBody] FlowAdvancer flows, CancellationToken cancellation)
    {
        var answer = await AskRunnerAsync(runner, id, cancellation);

        if (answer.IsStopped)
        {
            return TypedResults.Ok(new StoppedTask(id));
        }

        if (answer.IsUnreachable && await db.AgentRunSagaRows.AnyAsync(saga => saga.Id == id, cancellation))
        {
            return RefusalOf(id, answer).ToProblemResult();
        }

        var freed = await OrphanedTaskStop.BlockAsync(db, id, cancellation);

        if (freed is null)
        {
            return RefusalOf(id, answer).ToProblemResult();
        }

        await PbiChanges.PublishItemAsync(db, bus, freed.PbiId, id, OrphanedTaskStop.Actor, cancellation);
        await flows.AdvanceForTaskAsync(freed, cancellation);

        return TypedResults.Ok(new StoppedTask(id));
    }

    private static async Task<RunnerStopAnswer> AskRunnerAsync(IRunnerClient runner, string id, CancellationToken cancellation)
    {
        try
        {
            return new RunnerStopAnswer(await runner.StopAsync(id, cancellation), null);
        }
        catch (HttpRequestException error)
        {
            return new RunnerStopAnswer(false, error.Message);
        }
    }

    private static Problem RefusalOf(string id, RunnerStopAnswer answer)
    {
        return answer.IsUnreachable
            ? new Problem(502, $"The agent-runner didn't answer: {answer.Error}")
            : Problem.Conflict($"{id} isn't an agent task in progress: there is nothing to stop.");
    }
}
