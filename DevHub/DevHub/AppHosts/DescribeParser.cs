using System.Text.Json.Nodes;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.AppHosts;

// "aspire describe --format Json" is large (every environment variable, command and health report of every resource):
// only name, state, health, current targets and URLs are kept, as DevHub.AppHost/Scripts/state.ps1 does.
public static class DescribeParser
{
    private const string ParameterType = "Parameter";
    private const string TargetPrefix = "target.";

    public static IReadOnlyList<ResourceState> Parse(string output)
    {
        if (CliJson.ValueIn(output, '{')?["resources"] is not JsonArray resources)
            return [];

        return resources.OfType<JsonObject>()
            .Where(resource => CliJson.Text(resource, "resourceType") != ParameterType)
            .Select(ToState)
            .ToList();
    }

    private static ResourceState ToState(JsonObject resource) =>
        new(
            CliJson.Text(resource, "displayName") ?? CliJson.Text(resource, "name") ?? "",
            CliJson.Text(resource, "state") ?? "",
            CliJson.Text(resource, "healthStatus"),
            TargetsOf(resource),
            UrlsOf(resource)
        );

    private static Dictionary<string, string> TargetsOf(JsonObject resource) =>
        (resource["properties"] as JsonObject ?? [])
            .Where(property => property.Key.StartsWith(TargetPrefix, StringComparison.Ordinal))
            .ToDictionary(property => property.Key[TargetPrefix.Length..], property => property.Value?.ToString() ?? "");

    private static string[] UrlsOf(JsonObject resource) =>
        (resource["urls"] as JsonArray ?? [])
            .OfType<JsonObject>()
            .Select(url => CliJson.Text(url, "url"))
            .OfType<string>()
            .ToArray();
}
