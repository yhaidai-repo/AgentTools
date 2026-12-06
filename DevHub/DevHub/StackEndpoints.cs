using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;

namespace DevSecrets.DevHub;

public static class StackEndpoints
{
    public const string HealthPath = "/health";
    private const string StackPath = "/stack";
    private const int DefaultLogLines = 200;

    public static WebApplication MapStackEndpoints(this WebApplication app)
    {
        var calls = app.MapGroup("").AddEndpointFilter<AspireProblemFilter>();

        app.MapGet(HealthPath, () => TypedResults.Ok("ok"));
        calls.MapGet("/services", GetServices);
        calls.MapGet("/stacks", (StackService stacks) => TypedResults.Ok(stacks.GetSummaries()));
        calls.MapGet(StackPath, GetStatusAsync);
        calls.MapPost(StackPath, StartAsync);
        calls.MapDelete(StackPath, StopAsync);
        calls.MapGet($"{StackPath}/logs/{{service}}", ReadLogAsync);
        calls.MapGet($"{StackPath}/dashboard", GetDashboardAsync);
        calls.MapGet("/repos/branch", FindBranchAsync);

        return app;
    }

    private static IResult GetServices(StackService stacks, string? project = null)
    {
        var services = stacks.GetServices(project);

        return services.IsSuccess ? TypedResults.Ok(services.Value) : services.ToResult().ToProblem();
    }

    private static async Task<IResult> GetStatusAsync(StackService stacks, CancellationToken cancellationToken, string? project = null)
    {
        var status = await stacks.GetStatusAsync(project, cancellationToken);

        return status.IsSuccess ? TypedResults.Ok(status.Value) : status.ToResult().ToProblem();
    }

    private static async Task<IResult> GetDashboardAsync(StackService stacks, CancellationToken cancellationToken, string? project = null)
    {
        var dashboard = await stacks.GetDashboardAsync(project, cancellationToken);

        return dashboard.IsSuccess ? TypedResults.Ok(dashboard.Value) : dashboard.ToResult().ToProblem();
    }

    private static async Task<IResult> StartAsync(StartStackRequest request, StackService stacks, CancellationToken cancellationToken)
    {
        var result = await stacks.StartAsync(request, cancellationToken);

        return result.IsSuccess ? TypedResults.Accepted(StackPath) : result.ToProblem();
    }

    // Without ?owner= it stops any stack (a person at the console); with it, only that owner's or an unclaimed one.
    private static async Task<IResult> StopAsync(StackService stacks, string? owner = null, string? project = null)
    {
        // Not the request's token: a client that gives up must not leave a half-stopped stack.
        var result = await stacks.StopAsync(project, owner, CancellationToken.None);

        return result.IsSuccess ? TypedResults.Ok(result.Value) : result.ToResult().ToProblem();
    }

    // A branch of a repo's checkout on this PC (PowerLoom's branch reviews of branches that aren't pushed).
    private static async Task<IResult> FindBranchAsync(string repo, string branch, StackRegistry stacks, CancellationToken cancellationToken, string? project = null)
    {
        var stack = stacks.Find(project);

        if (!stack.IsSuccess)
            return stack.ToResult().ToProblem();

        var found = await stack.Value!.Repos.FindAsync(repo, branch, cancellationToken);

        return found.IsSuccess ? TypedResults.Ok(found.Value) : found.ToResult().ToProblem();
    }

    private static async Task<IResult> ReadLogAsync(
        string service,
        StackService stacks,
        CancellationToken cancellationToken,
        int lines = DefaultLogLines,
        bool error = false,
        string? project = null
    )
    {
        var log = await stacks.ReadLogAsync(project, service, error, lines, cancellationToken);

        return log.IsSuccess ? TypedResults.Ok(log.Value) : log.ToResult().ToProblem();
    }
}
