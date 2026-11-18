using System.Text.RegularExpressions;
using PowerLoom.AzureIntegration.Features.LocalMongo.Models;
using PowerLoom.AzureIntegration.Settings;
using PowerLoom.Contracts;

namespace PowerLoom.AzureIntegration.Features.LocalMongo;

// Configuration → Data → Local Mongo: the vault's switch and its connections, kept apart from Read Azure's Mongo accounts. A
// connection is added once and then only switched or removed; its string is never read back by the page. Added with a string,
// it is refused unless its host is on this PC or a container PowerLoom started (LocalMongoHostCheck); added without one,
// PowerLoom's sandbox service starts the server and the connection is made here, so the sign-in never reaches the browser.
// A name a Read Azure Mongo account uses is refused, so a tool call can't mean either server.
public sealed partial class LocalMongoConnections(LocalMongoSettingsStore store, ReadAzureSettingsStore readAzureStore, LocalMongoHostCheck hostCheck, ILocalMongoProvisioner provisioner)
{
    private const int MinHostPort = 1024;
    private const int MaxHostPort = 65535;

    public async Task SetEnabledAsync(string vault, bool enabled, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);

        settings.Enabled = enabled;
        await store.SaveAsync(vault, settings, cancellation);
    }

    public async Task<Outcome<LocalMongoConnectionSettings>> AddAsync(string vault, string name, string? connectionString, int? hostPort, CancellationToken cancellation)
    {
        var problem = HostPortProblemOf(hostPort) ?? await NameProblemOfAsync(vault, name.Trim(), cancellation);

        if (problem is not null)
            return Outcome<LocalMongoConnectionSettings>.Failure(problem);

        var connection = await NewConnectionAsync(vault, name.Trim(), connectionString?.Trim() ?? "", hostPort, cancellation);

        return connection.Ok ? await SaveNewAsync(vault, connection.Value, cancellation) : connection;
    }

    public async Task<Outcome<LocalMongoConnectionSettings>> SetConnectionEnabledAsync(string vault, string name, bool enabled, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var connection = settings.Find(name);

        if (connection is null)
            return Outcome<LocalMongoConnectionSettings>.Failure(NotFound(name));

        connection.Enabled = enabled;
        await store.SaveAsync(vault, settings, cancellation);

        return Outcome<LocalMongoConnectionSettings>.Success(connection);
    }

    // A server PowerLoom started goes with its connection (its data stays on the volume, so the same name finds it again); one that was typed in is only unregistered.
    public async Task<Outcome<bool>> RemoveAsync(string vault, string name, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);
        var connection = settings.Find(name);

        if (connection is null)
            return Outcome<bool>.Success(true);

        var removed = connection.Managed ? await provisioner.RemoveAsync(vault, connection.Name, cancellation) : Outcome<bool>.Success(true);

        if (!removed.Ok)
            return removed;

        settings.Connections.Remove(connection);
        await store.SaveAsync(vault, settings, cancellation);

        return Outcome<bool>.Success(true);
    }

    // Starting a server can take minutes, so the settings are read again after it: a change made meanwhile is kept, a name taken
    // meanwhile is refused, and a server whose connection could not be saved is removed again (its name would answer "exists").
    private async Task<Outcome<LocalMongoConnectionSettings>> SaveNewAsync(string vault, LocalMongoConnectionSettings connection, CancellationToken cancellation)
    {
        try
        {
            var problem = await NameProblemOfAsync(vault, connection.Name, cancellation);

            if (problem is not null)
                return await DiscardedAsync(vault, connection, Outcome<LocalMongoConnectionSettings>.Failure(problem), cancellation);

            var settings = await store.ReadAsync(vault, cancellation);

            settings.Connections.Add(connection);
            await store.SaveAsync(vault, settings, cancellation);

            return Outcome<LocalMongoConnectionSettings>.Success(connection);
        }
        catch
        {
            await DiscardedAsync(vault, connection, Outcome<LocalMongoConnectionSettings>.Success(connection), CancellationToken.None);

            throw;
        }
    }

    private async Task<Outcome<LocalMongoConnectionSettings>> DiscardedAsync(string vault, LocalMongoConnectionSettings connection, Outcome<LocalMongoConnectionSettings> result, CancellationToken cancellation)
    {
        if (connection.Managed)
            await provisioner.RemoveAsync(vault, connection.Name, cancellation);

        return result;
    }

    private async Task<Problem?> NameProblemOfAsync(string vault, string name, CancellationToken cancellation) =>
        ProblemOf(await store.ReadAsync(vault, cancellation), await readAzureStore.ReadAsync(vault, cancellation), name);

    private async Task<Outcome<LocalMongoConnectionSettings>> NewConnectionAsync(string vault, string name, string connectionString, int? hostPort, CancellationToken cancellation)
    {
        if (connectionString.Length == 0)
            return await StartedConnectionAsync(vault, name, hostPort, cancellation);

        var hostProblem = hostCheck.ProblemOf(connectionString);

        return hostProblem is null ? Outcome<LocalMongoConnectionSettings>.Success(TypedConnection(name, connectionString, hostPort)) : Outcome<LocalMongoConnectionSettings>.Failure(Problem.Invalid(hostProblem));
    }

    private async Task<Outcome<LocalMongoConnectionSettings>> StartedConnectionAsync(string vault, string name, int? hostPort, CancellationToken cancellation)
    {
        var server = await provisioner.ProvisionAsync(vault, name, hostPort, cancellation);

        return server.Ok ? Outcome<LocalMongoConnectionSettings>.Success(ManagedConnection(name, server.Value)) : Outcome<LocalMongoConnectionSettings>.Failure(server.Problem);
    }

    private static Problem? ProblemOf(LocalMongoSettings settings, ReadAzureSettings readAzure, string name)
    {
        if (!ConnectionName().IsMatch(name))
            return Problem.Invalid("A connection name is 1–40 letters, digits, '_' or '-'; agents pick the connection by it. The server's container is named after it too.");

        if (settings.Find(name) is not null)
            return Problem.Conflict($"{name} is a Local Mongo connection of this vault already: remove it first to replace it.");

        return UsedByReadMongo(readAzure, name) ? Problem.Conflict($"{name} is a Read Azure Mongo account of this vault: use another name, so a tool call can't mean either server.") : null;
    }

    private static bool UsedByReadMongo(ReadAzureSettings readAzure, string name) =>
        readAzure.Resources.Any(resource => resource.Kind == AzureResourceKinds.Mongo && (resource.Name.Equals(name, StringComparison.OrdinalIgnoreCase) || resource.Target.Equals(name, StringComparison.OrdinalIgnoreCase)));

    private static Problem? HostPortProblemOf(int? hostPort) =>
        hostPort is null or >= MinHostPort and <= MaxHostPort ? null : Problem.Invalid($"A host port is a whole number from {MinHostPort} to {MaxHostPort}.");

    private static LocalMongoConnectionSettings TypedConnection(string name, string connectionString, int? hostPort)
    {
        var target = MongoConnectionStrings.Parse(connectionString)!;

        return new LocalMongoConnectionSettings { Name = name, Server = target.Server, Database = target.Database, ConnectionString = connectionString, Enabled = true, HostPort = hostPort };
    }

    // The container's name on the instances' network, signed in as the root user of the service's answer. The one-server string
    // holds the driver to it (`directConnection`), so it never follows the replica set's member list.
    private static LocalMongoConnectionSettings ManagedConnection(string name, ProvisionedMongoServer server)
    {
        var connectionString = $"mongodb://{Uri.EscapeDataString(server.User)}:{Uri.EscapeDataString(server.Password)}@{server.Host}:{server.Port}/?authSource=admin&directConnection=true";

        return new LocalMongoConnectionSettings { Name = name, Server = $"{server.Host}:{server.Port}", Database = "", ConnectionString = connectionString, Enabled = true, HostPort = server.HostPort, Managed = true };
    }

    private static Problem NotFound(string name) => Problem.NotFound($"{name} isn't a Local Mongo connection of this vault.");

    [GeneratedRegex(@"^[a-z0-9][a-z0-9_-]{0,39}$", RegexOptions.IgnoreCase)]
    private static partial Regex ConnectionName();
}
