using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Tasks.EndTask.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.EndTask;

// The agent-runner ends the task of a run (single write API, stage 2): done, back to open for a provider's limit, blocked with a
// reason, or one more failed attempt. status_history records the runner as the actor, with the run. A task no longer in
// progress, or handed out again for a later run, is left alone (`applied` false), so a repeated, concurrent or late call writes
// nothing twice. The PBI's status follows from the run's own end (AgentRunSaga), not from here.
public static class EndTaskEndpoint
{
    [WolverinePost("/api/tasks/{id}/end")]
    public static async Task<Results<Ok<TaskEnded>, ProblemHttpResult>> Post(string id, EndTaskRequest request, PowerLoomDbContext db, CancellationToken cancellation)
    {
        var problem = ProblemOf(request);

        if (problem is not null)
            return problem.ToProblemResult();

        var ended = await TaskEnding.EndAsync(db, id, request.Outcome, request.Reason, request.MaxFailures ?? 0, request.RunId, cancellation);

        return ended is null ? Problem.NotFound($"{id} doesn't exist.").ToProblemResult() : TypedResults.Ok(ended);
    }

    private static Problem? ProblemOf(EndTaskRequest request)
    {
        if (request.Outcome != TaskEndKind.Done && string.IsNullOrWhiteSpace(request.Reason))
            return Problem.Invalid($"An end \"{request.Outcome}\" needs its reason.");

        return request.Outcome == TaskEndKind.Failed && request.MaxFailures is null or < 1 ? Problem.Invalid("A failed end needs the agent's maxFailures (1 or more).") : null;
    }
}
