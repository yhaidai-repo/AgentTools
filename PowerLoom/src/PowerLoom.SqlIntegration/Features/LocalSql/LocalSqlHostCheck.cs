using System.Text.RegularExpressions;
using PowerLoom.SqlIntegration.Features.Connections;

namespace PowerLoom.SqlIntegration.Features.LocalSql;

// Local SQL writes only reach this PC's own SQL Server (user decision 2026-11-06): the host of a connection must be a
// loopback address or a container PowerLoom itself started. The host is read the way the agent-runner's driver reads it
// (`tcp:` prefix, `\instance`, `,port`, and `.` or `(local)` for localhost). This is the check at save time; the
// agent-runner checks again on every write, so a row edited afterwards is refused too.
public sealed partial class LocalSqlHostCheck(IProvisionedSqlHosts provisioned)
{
    private static readonly HashSet<string> LoopbackHosts = new(["localhost", "127.0.0.1", "::1"], StringComparer.OrdinalIgnoreCase);
    private static readonly string[] LocalAliases = [".", "(.)", "(local)", "(localdb)"];

    // Why the string may not be saved as a Local SQL connection, or null when its host is local.
    public string? ProblemOf(string connectionString)
    {
        var servers = SqlConnectionStrings.ServerValues(connectionString);

        if (servers is null || servers.Count == 0 || servers[0].Length == 0)
            return SqlConnectionStrings.NotAConnectionString;

        if (servers.Count > 1)
            return "Name the server once: Server, Data Source, Address and Network Address are the same key, and a string with two of them is read differently by different drivers.";

        var host = HostOf(servers[0]);

        if (host is null)
            return "Named pipes aren't supported; use a TCP address (localhost, 127.0.0.1 or ::1).";

        return IsLocal(host) ? null : $"Local SQL changes only this PC's own SQL Server: the host must be localhost, 127.0.0.1 or ::1 (or a container PowerLoom started), and \"{host}\" isn't. Use Read SQL for a remote server.";
    }

    private bool IsLocal(string host) => LoopbackHosts.Contains(host) || provisioned.Contains(host);

    // The driver's reading of a Data Source: null for a named pipe; the host without `tcp:`, `\instance` and `,port`.
    private static string? HostOf(string server)
    {
        if (NamedPipe().IsMatch(server))
            return null;

        var host = TcpPrefix().Replace(server, "");

        host = BeforeLast(host, '\\');
        host = BeforeLast(host, ',');
        host = host.Trim();

        return LocalAliases.Contains(host, StringComparer.OrdinalIgnoreCase) ? "localhost" : host.Trim('[', ']').ToLowerInvariant();
    }

    // `^(.*)\\(.*)$` and `^(.*),(.*)$`: greedy, so it is the last separator that counts.
    private static string BeforeLast(string text, char separator)
    {
        var index = text.LastIndexOf(separator);

        return index < 0 ? text : text[..index].Trim();
    }

    [GeneratedRegex(@"^np:", RegexOptions.IgnoreCase)]
    private static partial Regex NamedPipe();

    [GeneratedRegex(@"^tcp:", RegexOptions.IgnoreCase)]
    private static partial Regex TcpPrefix();
}
