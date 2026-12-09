using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Contracts;
using PowerLoom.Features.Tasks.SettleTask.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.SettleTask;

// The agent-runner settles the task of a committed run that is still in progress (single write API, stage 2): it waits for items,
// is released to run again, keeps what a budget stop waits for, or keeps the count of its partial results. A task no longer in
// progress, or handed out again for a later run, is left alone (`applied` false). The PBI's status follows from the run's own end (AgentRunSaga).
public static class SettleTaskEndpoint
{
    [WolverinePost("/api/tasks/{id}/settle")]
    public static async Task<Results<Ok<SettledTask>, ProblemHttpResult>> Post(string id, SettleTaskRequest request, PowerLoomDbContext db, CancellationToken cancellation)
    {
        if (ProblemOf(request) is { } problem)
            return problem.ToProblemResult();

        var applied = await TaskSettling.SettleAsync(db, id, request, cancellation);

        return applied is null ? Problem.NotFound($"{id} doesn't exist.").ToProblemResult() : TypedResults.Ok(new SettledTask(applied.Value));
    }

    private static Problem? ProblemOf(SettleTaskRequest request)
    {
        if (request.RunId is null)
            return Problem.Invalid("A settlement names its run, so a task handed out again for a later run is left alone.");

        if (request.Kind is SettleKind.Rerun or SettleKind.Partial)
            return request is { PartialResults: >= 0 } && (request.Kind is SettleKind.Rerun || request.PartialResults > 0) ? null : Problem.Invalid("A partial result's settlement says how many came in a row (a rerun may count none).");

        return request.Ids.Count > 0 ? null : Problem.Invalid("A settlement names the items it waits for or that are closed.");
    }
}
