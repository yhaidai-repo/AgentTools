using System.Text.Json;
using System.Text.Json.Serialization;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Manifest;

internal static class ManifestLoader
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };

    // The environment is the one given, else the manifest's default, else local.
    public static LoadedManifest Load(string manifestPath, string? environment = null)
    {
        var directory = Path.GetDirectoryName(manifestPath)!;
        var map = MapReader.ReadBeside(directory);
        var manifest = WithMapRepos(Read(manifestPath), map);
        var resolvedEnvironment = environment ?? manifest.DefaultEnvironment ?? ConfigMapping.LocalEnvironment;

        Validate(manifestPath, manifest);

        return new LoadedManifest(WithConfiguration(manifest, map, resolvedEnvironment), resolvedEnvironment, directory);
    }

    public static ProjectManifest Read(string manifestPath)
    {
        if (!File.Exists(manifestPath))
        {
            throw new FileNotFoundException($"Manifest '{manifestPath}' not found.", manifestPath);
        }

        return JsonSerializer.Deserialize<ProjectManifest>(File.ReadAllText(manifestPath), Options)
            ?? throw new InvalidOperationException($"Manifest '{manifestPath}' is empty.");
    }

    // The manifest's own repos win over those of map.json.
    private static ProjectManifest WithMapRepos(ProjectManifest manifest, MapFile map)
    {
        var repos = new Dictionary<string, string>(map.Repos);

        foreach (var (name, folder) in manifest.Repos)
        {
            repos[name] = folder;
        }

        return manifest with { Repos = repos };
    }

    private static void Validate(string manifestPath, ProjectManifest manifest)
    {
        var problems = ManifestValidator.Validate(manifest);

        if (problems.Count > 0)
        {
            throw new InvalidOperationException(
                $"Manifest '{manifestPath}' is invalid:{Environment.NewLine}{string.Join(Environment.NewLine, problems)}");
        }
    }

    private static ProjectManifest WithConfiguration(ProjectManifest manifest, MapFile map, string environment)
    {
        var names = manifest.Resources.Keys.ToHashSet();

        return manifest with
        {
            Resources = manifest.Resources.ToDictionary(
                resource => resource.Key,
                resource => ConfigMapping.Apply(resource.Key, resource.Value, map, names, environment)),
        };
    }
}
