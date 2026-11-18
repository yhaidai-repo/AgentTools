namespace PowerLoom.AzureIntegration.Features.LocalMongo;

// Local Mongo reaches only this PC's own MongoDB (user decision 2026-11-18): the host of a connection must be a loopback
// address or a container PowerLoom itself started. This is the check at save time; the agent side checks again, from the
// driver's own parse of the string, on every use, so a row edited afterwards is refused too.
public sealed class LocalMongoHostCheck(IProvisionedMongoHosts provisioned)
{
    private static readonly HashSet<string> LoopbackHosts = new(["localhost", "127.0.0.1", "::1"], StringComparer.OrdinalIgnoreCase);

    // Why the string may not be saved as a Local Mongo connection, or null when its one server is local.
    public string? ProblemOf(string connectionString)
    {
        var shape = MongoConnectionStrings.ShapeProblemOf(connectionString);

        if (shape is not null)
            return shape;

        var host = MongoConnectionStrings.Parse(connectionString)!.Host;

        return IsLocal(host) ? null : $"Local Mongo reaches only this PC's own MongoDB: the host must be localhost, 127.0.0.1 or ::1 (or a container PowerLoom started), and \"{host}\" isn't. Use Read Azure's Mongo for a remote server.";
    }

    private bool IsLocal(string host) => LoopbackHosts.Contains(host) || provisioned.Contains(host);
}
