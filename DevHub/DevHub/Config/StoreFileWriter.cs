using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.Config;

// Writes the project's manifest.json and map.json in one form: two-space JSON, LF, resources and projects sorted, every
// project's settings sorted case-insensitively; a resource's own keys and the manifest's other keys keep their order.
public static class StoreFileWriter
{
    public const string ManifestFile = "manifest.json";
    public const string MapFile = "map.json";

    private static readonly JsonSerializerOptions FileJson = new() { WriteIndented = true, NewLine = "\n", Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    // A map.json is written when the project has one or the map has content: a store without configuration projects has none.
    public static void Write(string folder, JsonObject manifest, JsonObject map, bool writeMap)
    {
        WriteFile(Path.Combine(folder, ManifestFile), SortedResources(manifest));

        if (writeMap)
        {
            WriteFile(Path.Combine(folder, MapFile), SortedMap(map));
        }
    }

    private static void WriteFile(string path, JsonObject content)
    {
        var temp = $"{path}.tmp";

        File.WriteAllText(temp, content.ToJsonString(FileJson) + "\n");
        File.Move(temp, path, overwrite: true);
    }

    private static JsonObject SortedResources(JsonObject manifest)
    {
        var sorted = new JsonObject();

        foreach (var entry in manifest)
        {
            sorted[entry.Key] = entry.Key == "resources" ? SortedKeys(entry.Value!.AsObject(), StringComparer.Ordinal) : entry.Value?.DeepClone();
        }

        return sorted;
    }

    private static JsonObject SortedMap(JsonObject map)
    {
        var projects = map["projects"]?.AsObject() ?? [];
        var sortedProjects = new JsonObject();

        foreach (var project in projects.OrderBy(project => project.Key, StringComparer.Ordinal))
            sortedProjects[project.Key] = SortedKeys(project.Value!.AsObject(), StringComparer.OrdinalIgnoreCase);

        var written = new JsonObject { ["projects"] = sortedProjects };

        if (map["repos"] is { } repos)
        {
            written["repos"] = repos.DeepClone();
        }

        return written;
    }

    private static JsonObject SortedKeys(JsonObject node, StringComparer order)
    {
        var sorted = new JsonObject();

        foreach (var entry in node.OrderBy(entry => entry.Key, order))
            sorted[entry.Key] = entry.Value?.DeepClone();

        return sorted;
    }
}
