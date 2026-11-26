using System.Text.Json.Nodes;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.AppHosts;

// "aspire logs <resource> --format Json": {"logs":[{"content", "isError"}]}. Anything else is taken as plain lines.
public static class LogParser
{
    public static IReadOnlyList<LogLine> Parse(string output)
    {
        var json = output.TrimStart().StartsWith('{') ? CliJson.ValueIn(output, '{') : null;

        if (json?["logs"] is JsonArray logs)
            return logs.OfType<JsonObject>().Select(ToLine).ToList();

        return output.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(line => new LogLine(line.TrimEnd('\r'), false)).ToList();
    }

    private static LogLine ToLine(JsonObject entry) =>
        new(CliJson.Text(entry, "content") ?? "", string.Equals(CliJson.Text(entry, "isError"), "true", StringComparison.OrdinalIgnoreCase));
}
