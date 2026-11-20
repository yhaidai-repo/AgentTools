using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;

namespace PowerLoom.Infrastructure.Messaging;

// Wolverine creates the saga's table when the first saga message arrives, but the open-task query reads it from the first dispatch on.
// The same definition Wolverine builds, created if missing, so a fresh database does not fail every dispatch before the first run.
public sealed class AgentRunSagaTableSetup(IServiceScopeFactory scopes) : IHostedService
{
    private const string CreateTable = $"""
        CREATE SCHEMA IF NOT EXISTS {WolverineTables.Schema};
        CREATE TABLE IF NOT EXISTS {WolverineTables.Schema}.{WolverineTables.AgentRunSagaTable} (
            id varchar NOT NULL,
            body jsonb NOT NULL,
            version integer NOT NULL DEFAULT 1,
            created timestamptz NOT NULL DEFAULT now(),
            last_modified timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT pkey_{WolverineTables.AgentRunSagaTable}_id PRIMARY KEY (id));
        """;

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlRawAsync(CreateTable, cancellationToken);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
