using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.AppHosts;

// "aspire ps --format Json": the AppHosts running on this PC. Their dashboard URLs carry login tokens: only DashboardOf
// reads one, for DevHub's own page.
public static class RunningAppHosts
{
    public static bool Contain(string output, string appHostFolder) => In(output, appHostFolder).Any();

    public static string? DashboardOf(string output, string appHostFolder) =>
        In(output, appHostFolder)
            .Select(appHost => CliJson.Text(appHost, "dashboardUrl"))
            .FirstOrDefault(url => !string.IsNullOrWhiteSpace(url));

    private static IEnumerable<JsonObject> In(string output, string appHostFolder)
    {
        if (CliJson.ValueIn(output, '[') is not JsonArray appHosts)
            throw new AspireCliException("aspire ps answered no list of AppHosts.");

        var folder = Path.TrimEndingDirectorySeparator(Path.GetFullPath(appHostFolder)) + Path.DirectorySeparatorChar;

        return appHosts.OfType<JsonObject>().Where(appHost => IsUnder(CliJson.Text(appHost, "appHostPath"), folder));
    }

    private static bool IsUnder(string? path, string folder) =>
        path is not null && Path.GetFullPath(path).StartsWith(folder, StringComparison.OrdinalIgnoreCase);
}
