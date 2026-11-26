using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;

namespace DevSecrets.DevHub;

// One service of a running stack: start, stop, restart, and switch one of its dependencies.
public static class ServiceEndpoints
{
    private const string ServicePath = "/stack/services/{service}";
    private const string StackPath = "/stack";

    public static WebApplication MapServiceEndpoints(this WebApplication app)
    {
        var services = app.MapGroup("").AddEndpointFilter<AspireProblemFilter>();

        services.MapPost($"{ServicePath}/start", StartAsync);
        services.MapPost($"{ServicePath}/stop", StopAsync);
        services.MapPost($"{ServicePath}/restart", RestartAsync);
        services.MapPost($"{ServicePath}/switch", SwitchAsync);

        return app;
    }

    // Not the request's token: a client that gives up must not leave a service half done.
    private static async Task<IResult> StartAsync(string service, ServiceOperations operations, string? project = null, string? owner = null) =>
        Accepted(await operations.StartAsync(new ServiceCall(service, project, owner), CancellationToken.None));

    private static async Task<IResult> RestartAsync(string service, ServiceOperations operations, string? project = null, string? owner = null) =>
        Accepted(await operations.RestartAsync(new ServiceCall(service, project, owner), CancellationToken.None));

    private static async Task<IResult> StopAsync(string service, ServiceOperations operations, string? project = null, string? owner = null) =>
        Accepted(await operations.StopAsync(new ServiceCall(service, project, owner), CancellationToken.None));

    private static async Task<IResult> SwitchAsync(string service, SwitchRequest request, ServiceOperations operations) =>
        Accepted(await operations.SwitchAsync(new ServiceCall(service, request.Project, request.Owner), request, CancellationToken.None));

    private static IResult Accepted(HubResult result) => result.IsSuccess ? TypedResults.Accepted(StackPath) : result.ToProblem();
}
