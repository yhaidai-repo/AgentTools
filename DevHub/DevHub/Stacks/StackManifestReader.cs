using System.Text.Json.Nodes;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// Reads what DevHub needs of a project's manifest.json, fresh on every call.
public static class StackManifestReader
{
    public static StackManifest Read(ProjectStack stack)
    {
        var manifest = stack.Files.ReadManifest();
        var repos = ReposOf(stack.Project.Directory, stack.Files.ReadMap(), manifest);
        var resources = DevSecretsFiles.ResourcesOf(manifest)
            .Where(entry => ManifestResources.IsStartable(entry.Value!.AsObject()))
            .ToDictionary(entry => entry.Key, entry => ToResource(entry.Key, entry.Value!.AsObject(), manifest));

        return new StackManifest(resources, repos, ManifestResources.Text(manifest, "defaultEnvironment"));
    }

    // As the AppHost reads them: map.json's repos, the manifest's own win, relative to the project folder.
    private static Dictionary<string, string> ReposOf(string directory, JsonObject map, JsonObject manifest)
    {
        var repos = new Dictionary<string, string>();

        foreach (var (name, folder) in RepoEntries(map).Concat(RepoEntries(manifest)))
            repos[name] = Path.GetFullPath(Path.Combine(directory, folder!.ToString()));

        return repos;
    }

    private static IEnumerable<KeyValuePair<string, JsonNode?>> RepoEntries(JsonObject file) => file["repos"] as JsonObject ?? [];

    private static PlannedResource ToResource(string name, JsonObject resource, JsonObject manifest) =>
        new(
            name,
            ManifestResources.Text(resource, "repo"),
            Texts(resource, "dependsOn"),
            PortsOf(resource),
            resource["health"] is JsonObject { Count: > 0 },
            Texts(resource, "configurable"),
            WorkerCheckHook.IsConfigured(manifest, resource)
        );

    private static string[] Texts(JsonObject resource, string property) =>
        (resource[property] as JsonArray ?? []).Select(entry => entry!.ToString()).ToArray();

    private static int[] PortsOf(JsonObject resource)
    {
        var extra = (resource["extraPorts"] as JsonObject ?? []).Select(entry => entry.Value?["port"]);

        return extra.Prepend(resource["port"]).OfType<JsonValue>().Select(port => port.GetValue<int>()).ToArray();
    }
}
