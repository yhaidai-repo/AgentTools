using DevSecrets.DevHub.Models;
using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.Config;

// The resources of the project's manifest.json as the UI and the agents' catalog see them ("apps").
public static class ManifestResources
{
    public const string DotnetType = "dotnet";
    public const string ContainerType = "container";

    public static string[] Projects(JsonObject resource) =>
        resource["configProjects"]?.AsArray().Select(project => project!.ToString()).ToArray() ?? [];

    // A hook lists in "reads" the named values its script reads itself.
    public static IEnumerable<(string Hook, string Value)> HookReads(JsonObject manifest) =>
        HooksOf(manifest).SelectMany(hook => (ReadsOf(hook.Value) ?? []).OfType<JsonValue>().Select(value => (hook.Key, value.ToString())));

    public static string[] HookNames(JsonObject manifest) => HooksOf(manifest).Select(hook => hook.Key).ToArray();

    public static string[] HooksWithoutReads(JsonObject manifest) =>
        HooksOf(manifest).Where(hook => ReadsOf(hook.Value) is null).Select(hook => hook.Key).ToArray();

    public static bool IsRunnable(JsonObject resource) => IsContainer(resource) || RunProject(resource) is not null;

    // The AppHost starts any resource with a path; one without it is only configured.
    public static bool IsStartable(JsonObject resource) => !string.IsNullOrWhiteSpace(Text(resource, "path"));

    public static bool IsContainer(JsonObject resource) => Text(resource, "type") == ContainerType;

    // "<repo>/<path>": how map.json names the project the resource starts.
    public static string? RunProject(JsonObject resource)
    {
        var repo = Text(resource, "repo");
        var path = Text(resource, "path");

        return Text(resource, "type") == DotnetType && repo is not null && path is not null ? $"{repo}/{path}" : null;
    }

    public static AppRun? ToRun(JsonObject resource)
    {
        if (!IsRunnable(resource))
        {
            return null;
        }

        var health = resource["health"] as JsonObject;

        return new AppRun(
            IsContainer(resource) ? ContainerType : null,
            RunProject(resource),
            Text(resource, "launchProfile"),
            health is null ? null : Text(health, "log"),
            health is null ? null : Text(health, "process"),
            ManagementUrl(resource),
            resource["requiresEnv"]?.AsObject().ToDictionary(variable => variable.Key, variable => variable.Value!.ToString()) ?? []
        );
    }

    public static string? Text(JsonObject node, string property) => node[property] is JsonValue value ? value.ToString() : null;

    private static JsonObject HooksOf(JsonObject manifest) => manifest["hooks"] as JsonObject ?? [];

    private static JsonArray? ReadsOf(JsonNode? hook) => (hook as JsonObject)?["reads"] as JsonArray;

    private static string? ManagementUrl(JsonObject resource)
    {
        var port = resource["extraPorts"]?["management"]?["port"];

        return port is null ? null : $"http://localhost:{port}";
    }
}
