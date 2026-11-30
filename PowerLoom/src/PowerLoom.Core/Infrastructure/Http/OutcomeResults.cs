using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;

namespace PowerLoom.Infrastructure.Http;

// Expected failures leave an endpoint as ProblemDetails with the problem's status.
public static class OutcomeResults
{
    // Typed results: the OpenAPI document shows the value and the ProblemDetails, not an opaque IResult.
    public static Results<Ok<T>, ProblemHttpResult> ToResult<T>(this Outcome<T> outcome)
        where T : notnull
    {
        return outcome.Ok ? TypedResults.Ok(outcome.Value) : outcome.Problem.ToProblemResult();
    }

    public static ProblemHttpResult ToProblemResult(this Problem problem)
    {
        return TypedResults.Problem(problem.Detail, statusCode: problem.Status, extensions: ExtensionsOf(problem));
    }

    public static ProblemDetails ToProblemDetails(this Problem problem)
    {
        var details = new ProblemDetails { Status = problem.Status, Detail = problem.Detail };

        foreach (var extension in ExtensionsOf(problem) ?? [])
            details.Extensions[extension.Key] = extension.Value;

        return details;
    }

    // A problem's link travels as the "link" extension of the ProblemDetails.
    private static Dictionary<string, object?>? ExtensionsOf(Problem problem)
    {
        return problem.Link is null ? null : new Dictionary<string, object?> { ["link"] = problem.Link };
    }
}
