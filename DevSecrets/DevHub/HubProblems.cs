using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub;

public static class HubProblems
{
    // A refused command as problem details; `detail` is the sentence for the caller.
    public static IResult ToProblem(this HubResult result) => TypedResults.Problem(result.Error, statusCode: result.StatusCode);
}
