using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Features.Reviews.FixTask.Models;
using PowerLoom.Infrastructure.Http;
using Wolverine.Http;

namespace PowerLoom.Features.Reviews.FixTask;

// review_createFixTask: the review's fix task (see ReviewFixTasks).
public static class ReviewFixTaskEndpoint
{
    [WolverinePost("/api/reviews/{prId}/fix-task")]
    public static async Task<Results<Ok<ReviewFixResult>, ProblemHttpResult>> Post(int prId, ReviewFixTaskRequest request, ReviewFixTasks fixes, CancellationToken cancellation)
    {
        var made = await fixes.CreateAsync(request.Vault, prId, request.RunId, cancellation);

        return made.Ok ? TypedResults.Ok(made.Value) : made.Problem!.ToProblemResult();
    }
}
