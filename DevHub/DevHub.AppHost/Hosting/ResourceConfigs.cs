using System.Text.Json.Nodes;

namespace DevHub.AppHost.Hosting;

// The per-run configuration of resources: a JSON file with one object per resource, for example the workers a
// background host runs. "environment" adds environment variables to that resource; hooks get the whole object.
internal sealed class ResourceConfigs(JsonObject configs)
{
    public static ResourceConfigs None { get; } = new([]);

    public static ResourceConfigs Load(string? path)
    {
        if (string.IsNullOrWhiteSpace(path))
        {
            return None;
        }

        if (!File.Exists(path))
        {
            throw new FileNotFoundException($"Config file '{path}' not found.", path);
        }

        return new ResourceConfigs(JsonNode.Parse(File.ReadAllText(path))?.AsObject() ?? []);
    }

    public string Json(string resource) => (configs[resource] ?? new JsonObject()).ToJsonString();

    public IReadOnlyDictionary<string, string> Environment(string resource)
    {
        var environment = configs[resource]?["environment"]?.AsObject() ?? [];

        return environment.ToDictionary(variable => variable.Key, variable => variable.Value?.GetValue<string>() ?? "");
    }
}
