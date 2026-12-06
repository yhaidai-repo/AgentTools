using DevHub.AppHost.Models;
using System.Text.Json;

namespace DevHub.AppHost.Manifest;

internal static class MapReader
{
    public const string FileName = "map.json";

    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    // map.json beside the manifest; none means a manifest without configuration projects.
    public static MapFile ReadBeside(string manifestDirectory)
    {
        var path = Path.Combine(manifestDirectory, FileName);

        if (!File.Exists(path))
        {
            return new MapFile();
        }

        var map = JsonSerializer.Deserialize<MapFile>(File.ReadAllText(path), Options)
            ?? throw new InvalidOperationException($"'{path}' is empty.");

        return map with { Projects = map.Projects ?? [], Repos = map.Repos ?? [] };
    }
}
