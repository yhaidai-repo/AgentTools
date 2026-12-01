using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Tasks.StopTask.Models;
using PowerLoom.Infrastructure.Runner;
using PowerLoom.Persistence;
using Wolverine;

namespace PowerLoom.Features.Tasks.StopTask;

// Stop on a running run (user decision 2026-10-26): the runner ends the agent at once; the run keeps what it has (its
// result, or its last words as a partial one) and its task is blocked until the user Re-runs it. The saga ends with the
// run's callback as for any other run. A task in progress that the runner doesn't run is freed here (OrphanedTaskStop), a
// queued start included; while the runner doesn't answer, only one without a run saga is, since another may well be running.
// The run page's Stop (task_stop) and a flow's Cancel both go through here, so a cancelled execution stops its runs the same way.
public sealed class TaskStops(IRunnerClient runner, PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows)
{
    public async Task<Outcome<StoppedTask>> StopAsync(string id, CancellationToken cancellation)
    {
        var answer = await AskRunnerAsync(id, cancellation);

        // The runner also holds a claimed task through its checks before a run starts: a run ends its task itself, a task with none
        // is freed here as one the runner doesn't run, or a start the daily budget refuses would hand it back open (bug 9000020).
        if (answer.IsStopped && await ActiveRuns.AnyAsync(db, id, cancellation))
        {
            return Outcome<StoppedTask>.Success(new StoppedTask(id));
        }

        if (answer.IsUnreachable && await db.AgentRunSagaRows.AnyAsync(saga => saga.Id == id, cancellation))
        {
            return Outcome<StoppedTask>.Failure(RefusalOf(id, answer));
        }

        var freed = await OrphanedTaskStop.BlockAsync(db, id, cancellation);

        if (freed is null)
        {
            return answer.IsStopped ? Outcome<StoppedTask>.Success(new StoppedTask(id)) : Outcome<StoppedTask>.Failure(RefusalOf(id, answer));
        }

        await PbiChanges.PublishItemAsync(db, bus, freed.PbiId, id, OrphanedTaskStop.Actor, cancellation);
        await flows.AdvanceForTaskAsync(freed, cancellation);

        return Outcome<StoppedTask>.Success(new StoppedTask(id));
    }

    private async Task<RunnerStopAnswer> AskRunnerAsync(string id, CancellationToken cancellation)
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
