namespace PowerLoom.SqlIntegration.Settings;

public sealed class SqlConnectionSettings
{
    // What agents pick the connection by: letters, digits, `_` and `-`.
    public string Name { get; set; } = "";

    // Taken from the connection string when it is saved, so the Settings page can show them without the string.
    public string Server { get; set; } = "";

    public string Database { get; set; } = "";

    // Stored in the database, never shown again (like the ADO token).
    public string ConnectionString { get; set; } = "";

    public bool Enabled { get; set; } = true;

    // Local SQL only: the port on this PC's loopback (127.0.0.1) that reaches the server, for programs on the PC that connect
    // to localhost,<port>. A provision of the same name asks for it again, so it stays when the server is removed and made again.
    public int? HostPort { get; set; }
}
