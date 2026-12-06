using System.Text.Json;
using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.Config;

// The launch profiles of a project ("<repo>/<path to .csproj>"): its Properties/launchSettings.json in the repo's folder of
// map.json. None when the file is missing or can't be read: the editor then takes a typed name.
public sealed class LaunchProfiles(DevSecretsFiles files)
{
    private static readonly JsonDocumentOptions Lenient = new() { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true };

    public string[] Of(string project)
    {
        var file = SettingsFileOf(project);

        if (file is null || !File.Exists(file))
        {
            return [];
        }

        return Read(file);
    }

    // Only a file inside the repo's folder: the project path comes from the request.
    private string? SettingsFileOf(string project)
    {
        var parts = project.Split('/', 2);

        if (parts.Length < 2 || files.ReadMap()["repos"]?[parts[0]] is not JsonValue folder)
        {
            return null;
        }

        var root = Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder.ToString())) + Path.DirectorySeparatorChar;
        var file = Path.GetFullPath(Path.Combine(root, Path.GetDirectoryName(parts[1]) ?? "", "Properties", "launchSettings.json"));

        return file.StartsWith(root, StringComparison.OrdinalIgnoreCase) ? file : null;
    }

    private static string[] Read(string file)
    {
        try
        {
            var profiles = JsonNode.Parse(File.ReadAllText(file), documentOptions: Lenient)?["profiles"] as JsonObject;

            return profiles?.Select(profile => profile.Key).ToArray() ?? [];
        }
        catch (Exception error) when (error is JsonException or IOException or UnauthorizedAccessException)
        {
            return [];
        }
    }
}
