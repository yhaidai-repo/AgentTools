using PowerLoom.AzureIntegration.Features.LocalMongo.Models;

namespace PowerLoom.AzureIntegration.Features.LocalMongo;

// Reads a MongoDB connection string without the driver: the backend only stores connections, the agent side's driver
// connects (as for SQL). The server is what follows the LAST '@' of the authority, the way the driver's own parser reads it, so
// userinfo can't dress a host up; anything the reading is unsure of is refused rather than guessed. This is the check at
// save time: the agent side parses the string again with the driver's library on every use.
public static class MongoConnectionStrings
{
    public const string NotAConnectionString = "Not a MongoDB connection string: it starts with mongodb:// and names one server, e.g. mongodb://user:password@localhost:27017/app.";

    public const string SeedList = "Name one server in a Local Mongo connection string, not a list.";

    public const string Srv = "A mongodb+srv:// string finds its servers in DNS, which can't be held to this PC: use mongodb:// with one server.";

    private const string Scheme = "mongodb://";
    private const string SrvScheme = "mongodb+srv://";

    // Null when the text isn't one this check reads: ShapeProblemOf says why.
    public static MongoConnectionTarget? Parse(string connectionString)
    {
        var authority = AuthorityOf(connectionString);

        if (authority is null)
            return null;

        var servers = ServersOf(authority);

        return servers.Count == 1 ? TargetOf(servers[0], connectionString) : null;
    }

    // Why the text is not a Local Mongo string, whatever its host, or null.
    public static string? ShapeProblemOf(string connectionString)
    {
        var text = connectionString.Trim();

        if (text.StartsWith(SrvScheme, StringComparison.OrdinalIgnoreCase))
            return Srv;

        var authority = AuthorityOf(text);

        if (authority is null)
            return NotAConnectionString;

        var servers = ServersOf(authority);

        if (servers.Count > 1)
            return SeedList;

        return servers.Count == 1 && TargetOf(servers[0], text) is not null ? null : NotAConnectionString;
    }

    // Between `mongodb://` and the first `/` or `?`, or the end.
    private static string? AuthorityOf(string connectionString)
    {
        var text = connectionString.Trim();

        if (!text.StartsWith(Scheme, StringComparison.OrdinalIgnoreCase))
            return null;

        var rest = text[Scheme.Length..];
        var end = rest.IndexOfAny(['/', '?']);

        return end < 0 ? rest : rest[..end];
    }

    private static List<string> ServersOf(string authority)
    {
        var at = authority.LastIndexOf('@');
        var hosts = at < 0 ? authority : authority[(at + 1)..];

        return hosts.Split(',', StringSplitOptions.TrimEntries).Where(server => server.Length > 0).ToList();
    }

    private static MongoConnectionTarget? TargetOf(string server, string connectionString)
    {
        var host = HostOf(server);

        return host is null ? null : new MongoConnectionTarget(host, server.ToLowerInvariant(), DatabaseOf(connectionString));
    }

    // The host alone, lower case, without brackets and port; null for text that is no host (an empty one, a percent escape, a space, a socket path).
    private static string? HostOf(string server)
    {
        var host = server.StartsWith('[') ? BracketedHost(server) : server.Split(':')[0];

        return string.IsNullOrWhiteSpace(host) || host.Any(character => character is '%' or '/' or ' ' or '\\') ? null : host.ToLowerInvariant();
    }

    private static string? BracketedHost(string server)
    {
        var close = server.IndexOf(']');

        return close < 0 ? null : server[1..close];
    }

    private static string DatabaseOf(string connectionString)
    {
        var rest = connectionString.Trim()[Scheme.Length..];
        var slash = rest.IndexOf('/');

        if (slash < 0)
            return "";

        var path = rest[(slash + 1)..];
        var end = path.IndexOf('?');

        return Uri.UnescapeDataString(end < 0 ? path : path[..end]);
    }
}
