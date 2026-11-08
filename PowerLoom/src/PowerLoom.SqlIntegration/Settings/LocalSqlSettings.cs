namespace PowerLoom.SqlIntegration.Settings;

// A vault's Local SQL (user decision 2026-11-06): agents with the integration switched on may change these SQL Server
// databases while the vault's switch is on. Its own connections, apart from Read SQL's, and only on this PC (loopback)
// or in a container PowerLoom started: saving anything else is refused, and the agent-runner checks the host again on
// every write.
public sealed class LocalSqlSettings
{
    public bool Enabled { get; set; }

    public List<SqlConnectionSettings> Connections { get; set; } = [];

    public SqlConnectionSettings? Find(string name) => Connections.Find(connection => connection.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
}
