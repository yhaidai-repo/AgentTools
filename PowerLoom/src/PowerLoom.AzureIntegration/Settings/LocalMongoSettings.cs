namespace PowerLoom.AzureIntegration.Settings;

// A vault's Local Mongo (user decision 2026-11-18): agents with the integration switched on may use these MongoDB servers
// while the vault's switch is on. Its own connections, apart from Read Azure's Mongo accounts, and only on this PC (loopback)
// or in a container PowerLoom started: saving anything else is refused, and the agent side checks the host again on every use.
public sealed class LocalMongoSettings
{
    public bool Enabled { get; set; }

    public List<LocalMongoConnectionSettings> Connections { get; set; } = [];

    public LocalMongoConnectionSettings? Find(string name) => Connections.Find(connection => connection.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
}
