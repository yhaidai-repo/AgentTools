using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace DevSecrets.DevHub.Config;

// The DevSecrets files, read fresh on every call: the project's manifest.json and map.json (outside git, in the project
// folder), the named values in values.<name>.json (outside git).
public sealed partial class DevSecretsFiles
{
    public const string ExtendsKey = "$extends";

    private static readonly JsonDocumentOptions Lenient = new() { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true };

    private readonly IOptions<DevHubOptions> options;
    private readonly string? projectDirectory;

    public DevSecretsFiles(IOptions<DevHubOptions> options)
        : this(options, null)
    {
    }

    private DevSecretsFiles(IOptions<DevHubOptions> options, string? projectDirectory)
    {
        this.options = options;
        this.projectDirectory = projectDirectory;
    }

    // The same files for another project's folder; the values files are shared by all projects.
    public DevSecretsFiles ForProject(string directory) => new(options, directory);

    private string ProjectDirectory => projectDirectory ?? options.Value.ProjectDir;

    public bool HasProject => !string.IsNullOrWhiteSpace(ProjectDirectory);

    public JsonObject ReadManifest() => HasProject ? ReadLenient(ManifestPath) : [];

    // The manifest's resources: what the UI calls apps.
    public JsonObject ReadServices() => ResourcesOf(ReadManifest());

    // A project without configuration projects needs no map.json (the AppHost reads it the same way).
    public bool HasMapFile => HasProject && File.Exists(MapPath);

    public JsonObject ReadMap() => HasMapFile ? ReadLenient(MapPath) : [];

    // A file the UI can't read at all: the manifest missing, either file not valid JSON or not an object. Every call is
    // refused with the reason instead of failing; a file with comments is still read (leniently).
    public string? UnreadableRefusal() => HasProject ? FileRefusal(ManifestPath, isRequired: true, allowComments: true) ?? FileRefusal(MapPath, isRequired: false, allowComments: true) : null;

    // The UI writes both files as plain JSON: one with comments or trailing commas (which the AppHost and the scripts
    // accept) would lose them silently, so a change is refused until the file is edited by hand.
    public string? FilesRefusal() => UnreadableRefusal() ?? FileRefusal(ManifestPath, isRequired: true, allowComments: false) ?? FileRefusal(MapPath, isRequired: false, allowComments: false);

    // Without a hook's "reads" the UI would call the values that hook needs unused and let them be deleted.
    public string? LayoutRefusal()
    {
        var hooks = ManifestResources.HooksWithoutReads(ReadManifest());

        return hooks.Length > 0
            ? $"manifest.json is for the old DevHub layout (hooks without 'reads': {string.Join(", ", hooks)}): use manifest.stage4.json."
            : null;
    }

    public static JsonObject ResourcesOf(JsonObject manifest)
    {
        if (manifest["resources"] is JsonObject existing)
        {
            return existing;
        }

        var created = new JsonObject();

        manifest["resources"] = created;

        return created;
    }

    // The environments: "dev", "local", … from values.<name>.json.
    public string[] ValuesFileNames()
    {
        return Directory.GetFiles(options.Value.ValuesDir, "values.*.json")
            .Select(path => Path.GetFileName(path)["values.".Length..^".json".Length])
            .Where(IsValuesFileName)
            .Order(StringComparer.Ordinal)
            .ToArray();
    }

    public JsonObject? ReadValues(string file)
    {
        var path = Path.Combine(options.Value.ValuesDir, $"values.{file}.json");

        return IsValuesFileName(file) && File.Exists(path) ? ReadObject(path) : null;
    }

    // Guards the file name against paths: it comes from the URL.
    public static bool IsValuesFileName(string file) => ValuesFileName().IsMatch(file);

    private string ManifestPath => Path.Combine(ProjectDirectory, StoreFileWriter.ManifestFile);

    private string MapPath => Path.Combine(ProjectDirectory, StoreFileWriter.MapFile);

    private static JsonObject ReadObject(string path) => JsonNode.Parse(File.ReadAllText(path))?.AsObject() ?? [];

    private static JsonObject ReadLenient(string path) =>
        JsonNode.Parse(File.ReadAllText(path), documentOptions: Lenient)?.AsObject() ?? [];

    private static string? FileRefusal(string path, bool isRequired, bool allowComments)
    {
        var name = Path.GetFileName(path);

        if (!File.Exists(path))
        {
            return isRequired ? $"{name} is missing from the project folder." : null;
        }

        var text = File.ReadAllText(path);
        var unreadable = RootRefusal(name, text, Lenient);

        if (unreadable is not null || allowComments)
        {
            return unreadable;
        }

        return RootRefusal(name, text, default) is null ? null : CommentsRefusal(name);
    }

    private static string CommentsRefusal(string name) =>
        $"{name} has comments or trailing commas: saving from the UI would drop them. Edit the file by hand.";

    // Null: a JSON object under these options.
    private static string? RootRefusal(string name, string text, JsonDocumentOptions options)
    {
        try
        {
            using var document = JsonDocument.Parse(text, options);

            return document.RootElement.ValueKind == JsonValueKind.Object ? null : $"{name} must hold a JSON object.";
        }
        catch (JsonException exception)
        {
            return $"{name} is not valid JSON: {exception.Message}";
        }
    }

    [GeneratedRegex("^[a-z0-9-]+$")]
    private static partial Regex ValuesFileName();
}
