using DevSecrets.DevHub.AppHosts;

namespace DevSecrets.DevHub;

// A failing Aspire CLI is answered as a problem that says so, not as an unexplained server error.
public sealed class AspireProblemFilter : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        try
        {
            return await next(context);
        }
        catch (AspireCliException e)
        {
            return TypedResults.Problem(e.Message, statusCode: StatusCodes.Status503ServiceUnavailable);
        }
    }
}
