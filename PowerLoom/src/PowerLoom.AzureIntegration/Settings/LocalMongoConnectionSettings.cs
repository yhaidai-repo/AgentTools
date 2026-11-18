namespace PowerLoom.AzureIntegration.Settings;

public sealed class LocalMongoConnectionSettings
{
    // What agents pick the connection by: letters, digits, `_` and `-`.
    public string Name { get; set; } = "";

    // `host:port` taken from the connection string when it is saved, so the Settings page can show it without the string.
    public string Server { get; set; } = "";

    // The database the string names, if any.
    public string Database { get; set; } = "";

    // Stored in the database, never shown again (like the ADO token).
    public string ConnectionString { get; set; } = "";

    public bool Enabled { get; set; } = true;

    // The port on this PC's loopback (127.0.0.1) that reaches a managed server, for programs on the PC that connect to localhost:<port>.
    public int? HostPort { get; set; }

    // True for a server PowerLoom's sandbox service started for this connection: removing the connection removes its container (the data stays on its volume).
    public bool Managed { get; set; }
}
