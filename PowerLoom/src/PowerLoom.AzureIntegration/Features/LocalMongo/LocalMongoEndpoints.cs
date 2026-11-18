using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.AzureIntegration.Features.LocalMongo.Models;
using PowerLoom.AzureIntegration.Settings;
using PowerLoom.Features.Repos.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.AzureIntegration.Features.LocalMongo;

// Configuration → Data → Local Mongo (user decision 2026-11-18): the vault's switch and its connections, apart from Read
// Azure's Mongo accounts. Which agents may use them is each agent's own switch (the `localMongo` integration in its Config).
public static class LocalMongoEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePut("/api/vaults/{vault}/local-mongo")]
    public static async Task<Ok> SetEnabled(string vault, EnabledRequest request, LocalMongoConnections connections, CancellationToken cancellation)
    {
        await connections.SetEnabledAsync(vault, request.Enabled, cancellation);

        return TypedResults.Ok();
    }

    // With a string it is checked and saved; without one a Mongo server is started on this PC and registered.
    [WolverinePost("/api/vaults/{vault}/local-mongo/connections")]
    public static async Task<Results<Ok<LocalMongoConnectionSummary>, ProblemHttpResult>> Add(string vault, AddLocalMongoConnectionRequest request, LocalMongoConnections connections, CancellationToken cancellation)
    {
        var added = await connections.AddAsync(vault, request.Name, request.ConnectionString, request.HostPort, cancellation);

        return added.Ok ? TypedResults.Ok(SummaryOf(added.Value)) : added.Problem.ToProblemResult();
    }

    [WolverinePut("/api/vaults/{vault}/local-mongo/connections/{name}/enabled")]
    public static async Task<Results<Ok<LocalMongoConnectionSummary>, ProblemHttpResult>> SetConnectionEnabled(string vault, string name, EnabledRequest request, LocalMongoConnections connections, CancellationToken cancellation)
    {
        var changed = await connections.SetConnectionEnabledAsync(vault, name, request.Enabled, cancellation);

        return changed.Ok ? TypedResults.Ok(SummaryOf(changed.Value)) : changed.Problem.ToProblemResult();
    }

    [WolverineDelete("/api/vaults/{vault}/local-mongo/connections/{name}")]
    public static async Task<Results<Ok, ProblemHttpResult>> Remove(string vault, string name, [FromServices] LocalMongoConnections connections, CancellationToken cancellation)
    {
        var removed = await connections.RemoveAsync(vault, name, cancellation);

        return removed.Ok ? TypedResults.Ok() : removed.Problem.ToProblemResult();
    }

    private static LocalMongoConnectionSummary SummaryOf(LocalMongoConnectionSettings connection) => new(connection.Name, connection.Server, connection.Database, connection.Enabled, connection.HostPort);
}
