using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.AppHosts;

// "aspire ps --format Json": the AppHosts running on this PC. Its dashboard URLs carry login tokens and are never read.
public static class RunningAppHosts
{
    public static bool Contain(string output, string appHostFolder)
    {
        if (CliJson.ValueIn(output, '[') is not JsonArray appHosts)
            throw new AspireCliException("aspire ps answered no list of AppHosts.");

        var folder = Path.TrimEndingDirectorySeparator(Path.GetFullPath(appHostFolder)) + Path.DirectorySeparatorChar;

        return appHosts.OfType<JsonObject>()
            .Select(appHost => CliJson.Text(appHost, "appHostPath"))
            .Any(path => path is not null && Path.GetFullPath(path).StartsWith(folder, StringComparison.OrdinalIgnoreCase));
    }
}
