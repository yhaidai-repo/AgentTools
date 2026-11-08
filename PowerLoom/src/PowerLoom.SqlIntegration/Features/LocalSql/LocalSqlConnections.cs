using System.Text.RegularExpressions;
using PowerLoom.Contracts;
using PowerLoom.SqlIntegration.Features.Connections;
using PowerLoom.SqlIntegration.Settings;

namespace PowerLoom.SqlIntegration.Features.LocalSql;

// Settings → Local SQL: the vault's switch and its connections, kept apart from Read SQL's. A connection is added once and
// then only switched or removed; its string is never read back by the page. Saving one is refused unless its host is on
// this PC or a container PowerLoom started (LocalSqlHostCheck), and a name Read SQL uses is refused too, so a tool call
// can't mean either server.
public sealed partial class LocalSqlConnections(LocalSqlSettingsStore store, ReadSqlSettingsStore readSqlStore, LocalSqlHostCheck hostCheck)
{
    public async Task SetEnabledAsync(string vault, bool enabled, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);

        settings.Enabled = enabled;
        await store.SaveAsync(vault, settings, cancellation);
    }

    public async Task<Outcome<SqlConnectionSettings>> AddAsync(string vault, string name, string connectionString, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var readSql = await readSqlStore.ReadAsync(vault, cancellation);
        var problem = ProblemOf(settings, readSql, name.Trim(), connectionString.Trim());

        if (problem is not null)
            return Outcome<SqlConnectionSettings>.Failure(problem);

        var connection = NewConnection(name.Trim(), connectionString.Trim());

        settings.Connections.Add(connection);
        await store.SaveAsync(vault, settings, cancellation);

        return Outcome<SqlConnectionSettings>.Success(connection);
    }

    public async Task<Outcome<SqlConnectionSettings>> SetConnectionEnabledAsync(string vault, string name, bool enabled, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var connection = settings.Find(name);

        if (connection is null)
            return Outcome<SqlConnectionSettings>.Failure(NotFound(name));

        connection.Enabled = enabled;
        await store.SaveAsync(vault, settings, cancellation);

        return Outcome<SqlConnectionSettings>.Success(connection);
    }

    public async Task RemoveAsync(string vault, string name, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var removed = settings.Connections.RemoveAll(connection => connection.Name.Equals(name, StringComparison.OrdinalIgnoreCase));

        if (removed > 0)
            await store.SaveAsync(vault, settings, cancellation);
    }

    // The saved string of a connection, for the connection test.
    public async Task<Outcome<string>> ConnectionStringOfAsync(string vault, string name, CancellationToken cancellation)
    {
        var connection = (await store.ReadAsync(vault, cancellation)).Find(name);

        return connection is null ? Outcome<string>.Failure(NotFound(name)) : Outcome<string>.Success(connection.ConnectionString);
    }

    // Why a string may not be tested or saved as a Local SQL connection, or null.
    public string? HostProblemOf(string connectionString) => hostCheck.ProblemOf(connectionString);

    private Problem? ProblemOf(LocalSqlSettings settings, ReadSqlSettings readSql, string name, string connectionString)
    {
        if (!ConnectionName().IsMatch(name))
            return Problem.Invalid("A connection name is 1–40 letters, digits, '_' or '-'; agents pick the connection by it.");

        if (settings.Find(name) is not null)
            return Problem.Conflict($"{name} is a Local SQL connection of this vault already: remove it first to replace it.");

        if (readSql.Find(name) is not null)
            return Problem.Conflict($"{name} is a Read SQL connection of this vault: use another name, so a tool call can't mean either server.");

        var hostProblem = hostCheck.ProblemOf(connectionString);

        return hostProblem is null ? null : Problem.Invalid(hostProblem);
    }

    private static SqlConnectionSettings NewConnection(string name, string connectionString)
    {
        var target = SqlConnectionStrings.Parse(connectionString)!;

        return new SqlConnectionSettings { Name = name, Server = target.Server, Database = target.Database, ConnectionString = connectionString, Enabled = true };
    }

    private static Problem NotFound(string name) => Problem.NotFound($"{name} isn't a Local SQL connection of this vault.");

    [GeneratedRegex(@"^[A-Za-z0-9_-]{1,40}$")]
    private static partial Regex ConnectionName();
}
