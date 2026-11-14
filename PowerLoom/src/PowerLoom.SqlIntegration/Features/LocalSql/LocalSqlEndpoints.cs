using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;
using PowerLoom.Features.Repos.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.SqlIntegration.Features.Connections;
using PowerLoom.SqlIntegration.Features.Connections.Models;
using PowerLoom.SqlIntegration.Features.LocalSql.Models;
using PowerLoom.SqlIntegration.Settings;
using Wolverine.Http;

namespace PowerLoom.SqlIntegration.Features.LocalSql;

// Configuration → Data → Local SQL (user decision 2026-11-06): the vault's switch, its connections and the connection test, apart
// from Read SQL. Which agents may write is each agent's own switch (the `localSql` integration in its Config).
public static class LocalSqlEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePut("/api/vaults/{vault}/local-sql")]
    public static async Task<Ok> SetEnabled(string vault, EnabledRequest request, LocalSqlConnections connections, CancellationToken cancellation)
    {
        await connections.SetEnabledAsync(vault, request.Enabled, cancellation);

        return TypedResults.Ok();
    }

    [WolverinePost("/api/vaults/{vault}/local-sql/connections")]
    public static async Task<Results<Ok<SqlConnectionSummary>, ProblemHttpResult>> Add(string vault, AddSqlConnectionRequest request, LocalSqlConnections connections, CancellationToken cancellation)
    {
        var added = await connections.AddAsync(vault, request.Name, request.ConnectionString, request.HostPort, cancellation);

        return added.Ok ? TypedResults.Ok(SummaryOf(added.Value)) : added.Problem.ToProblemResult();
    }

    [WolverinePut("/api/vaults/{vault}/local-sql/connections/{name}/enabled")]
    public static async Task<Results<Ok<SqlConnectionSummary>, ProblemHttpResult>> SetConnectionEnabled(string vault, string name, EnabledRequest request, LocalSqlConnections connections, CancellationToken cancellation)
    {
        var changed = await connections.SetConnectionEnabledAsync(vault, name, request.Enabled, cancellation);

        return changed.Ok ? TypedResults.Ok(SummaryOf(changed.Value)) : changed.Problem.ToProblemResult();
    }

    [WolverinePut("/api/vaults/{vault}/local-sql/connections/{name}/host-port")]
    public static async Task<Results<Ok<SqlConnectionSummary>, ProblemHttpResult>> SetHostPort(string vault, string name, SetHostPortRequest request, LocalSqlConnections connections, CancellationToken cancellation)
    {
        var changed = await connections.SetHostPortAsync(vault, name, request.HostPort, cancellation);

        return changed.Ok ? TypedResults.Ok(SummaryOf(changed.Value)) : changed.Problem.ToProblemResult();
    }

    [WolverineDelete("/api/vaults/{vault}/local-sql/connections/{name}")]
    public static async Task<Ok> Remove(string vault, string name, [FromServices] LocalSqlConnections connections, CancellationToken cancellation)
    {
        await connections.RemoveAsync(vault, name, cancellation);

        return TypedResults.Ok();
    }

    // The same sign-in test as Read SQL's, through the agent-runner. A string whose host isn't local is answered without
    // the runner: it would be refused when saved, so there is nothing to sign in to.
    [WolverinePost("/api/vaults/{vault}/local-sql/test")]
    public static async Task<Results<Ok<SqlConnectionCheck>, ProblemHttpResult>> Test(string vault, TestSqlConnectionRequest request, LocalSqlConnections connections, ISqlConnectionTester tester, CancellationToken cancellation)
    {
        var connectionString = await ConnectionStringOfAsync(vault, request, connections, cancellation);

        if (!connectionString.Ok)
            return connectionString.Problem.ToProblemResult();

        var hostProblem = connections.HostProblemOf(connectionString.Value);

        if (hostProblem is not null)
            return TypedResults.Ok(new SqlConnectionCheck(false, hostProblem));

        return TypedResults.Ok(await tester.TestAsync(connectionString.Value, cancellation));
    }

    // The form's string, or the saved connection's when only its name is given.
    private static async Task<Outcome<string>> ConnectionStringOfAsync(string vault, TestSqlConnectionRequest request, LocalSqlConnections connections, CancellationToken cancellation)
    {
        if (!string.IsNullOrWhiteSpace(request.ConnectionString))
            return Outcome<string>.Success(request.ConnectionString.Trim());

        if (string.IsNullOrWhiteSpace(request.Name))
            return Outcome<string>.Failure(Problem.Invalid("Enter a connection string, or test a saved connection."));

        return await connections.ConnectionStringOfAsync(vault, request.Name.Trim(), cancellation);
    }

    private static SqlConnectionSummary SummaryOf(SqlConnectionSettings connection) => new(connection.Name, connection.Server, connection.Database, connection.Enabled, connection.HostPort);
}
