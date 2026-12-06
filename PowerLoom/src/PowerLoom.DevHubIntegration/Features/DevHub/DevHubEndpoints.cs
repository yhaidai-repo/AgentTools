using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.DevHubIntegration.Features.DevHub.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.DevHubIntegration.Features.DevHub;

// Settings → DevHub (user decision 2026-10-13): the vault's switch, DevHub's URL and token, and the test.
// Which agents may start stacks is each agent's own switch (the `devHub` integration in its Config).
public static class DevHubEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePut("/api/vaults/{vault}/devhub")]
    public static async Task<Results<Ok<DevHubSummary>, ProblemHttpResult>> Save(string vault, SaveDevHubRequest request, DevHubConnection connection, CancellationToken cancellation)
    {
        var saved = await connection.SaveAsync(vault, request, cancellation);

        return saved.Ok ? TypedResults.Ok(DevHubConnection.SummaryOf(saved.Value)) : saved.Problem.ToProblemResult();
    }

    // The stacks DevHub runs for its projects, for the DevHub tab's status card.
    [WolverineGet("/api/vaults/{vault}/devhub/stacks")]
    public static async Task<Ok<IReadOnlyList<DevHubStack>>> Stacks(string vault, DevHubStacks stacks, CancellationToken cancellation)
    {
        return TypedResults.Ok(await stacks.ListAsync(vault, cancellation));
    }

    // A POST, so only PowerLoom's own callers (with the service token) get the link: it carries the dashboard's login token.
    [WolverinePost("/api/vaults/{vault}/devhub/dashboard")]
    public static async Task<Results<Ok<DevHubDashboard>, ProblemHttpResult>> Dashboard(string vault, OpenDashboardRequest request, DevHubStacks stacks, CancellationToken cancellation)
    {
        return (await stacks.DashboardAsync(vault, request.Project, cancellation)).ToResult();
    }

    [WolverinePost("/api/vaults/{vault}/devhub/test")]
    public static async Task<Results<Ok<DevHubCheck>, ProblemHttpResult>> Test(string vault, TestDevHubRequest request, DevHubConnection connection, IDevHubTester tester, CancellationToken cancellation)
    {
        var target = await connection.TestTargetAsync(vault, request, cancellation);

        if (!target.Ok)
            return target.Problem.ToProblemResult();

        return TypedResults.Ok(await tester.TestAsync(target.Value, cancellation));
    }
}
