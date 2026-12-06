using System.Text.Json;
using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.Config;

// Changes to the resources of a candidate manifest.json ("apps" in the UI). Only the fields a save sends change: a field
// left out stays, an unchanged one is not rewritten, so a resource keeps the order of its keys. A new resource's keys come
// in the order of EditableKeys.
public static class AppChanges
{
    public static readonly string[] EditableKeys =
    [
        "type", "note", "repo", "path", "launchProfile", "args", "port", "targetPort", "extraPorts", "health", "env", "requiresEnv",
        "dependsOn", "consumesBus", "configProjects", "mounts", "build", "hooks"
    ];

    // Only consumers carry the flag.
    private static readonly string[] FlagKeys = ["consumesBus"];

    public static void Apply(JsonObject resources, string name, JsonObject fields)
    {
        var isNew = !resources.ContainsKey(name);
        var resource = ChildObject(resources, name);

        if (isNew)
        {
            resource["type"] = ManifestResources.DotnetType;
        }

        foreach (var key in EditableKeys.Where(fields.ContainsKey))
        {
            SetField(resource, key, fields[key]);
        }
    }

    // What each editable field holds in the manifest: a sent field of another shape would break every read of the file.
    private static readonly Dictionary<string, JsonValueKind> Kinds = new()
    {
        ["type"] = JsonValueKind.String, ["note"] = JsonValueKind.String, ["repo"] = JsonValueKind.String, ["path"] = JsonValueKind.String,
        ["launchProfile"] = JsonValueKind.String, ["args"] = JsonValueKind.Array, ["port"] = JsonValueKind.Number,
        ["targetPort"] = JsonValueKind.Number, ["extraPorts"] = JsonValueKind.Object, ["health"] = JsonValueKind.Object,
        ["env"] = JsonValueKind.Object, ["requiresEnv"] = JsonValueKind.Object, ["dependsOn"] = JsonValueKind.Array,
        ["consumesBus"] = JsonValueKind.True, ["configProjects"] = JsonValueKind.Array, ["mounts"] = JsonValueKind.Array,
        ["build"] = JsonValueKind.True, ["hooks"] = JsonValueKind.Object
    };

    private static readonly string[] StringLists = ["args", "dependsOn", "configProjects"];

    public static string[] UneditableKeys(JsonObject fields) => fields.Select(field => field.Key).Except(EditableKeys).ToArray();

    public static string[] WrongShapeKeys(JsonObject fields) =>
        EditableKeys.Where(fields.ContainsKey).Where(key => !HasShape(key, fields[key])).ToArray();

    // null removes a field; a flag is true or false.
    private static bool HasShape(string key, JsonNode? value)
    {
        if (value is null)
        {
            return true;
        }

        var kind = value.GetValueKind();
        var isFlag = Kinds[key] == JsonValueKind.True && kind is JsonValueKind.True or JsonValueKind.False;

        return (isFlag || kind == Kinds[key]) && (!StringLists.Contains(key) || ((JsonArray)value).All(IsText));
    }

    private static bool IsText(JsonNode? item) => item?.GetValueKind() == JsonValueKind.String;

    public static void Remove(JsonObject resources, string name) => resources.Remove(name);

    // The resource whose projects list this project, if any.
    public static string? AppOf(JsonObject resources, string project) =>
        resources.FirstOrDefault(resource => ManifestResources.Projects(resource.Value!.AsObject()).Contains(project)).Key;

    // Lists the project under this resource only.
    public static void MoveProject(JsonObject resources, string project, string app)
    {
        foreach (var entry in resources)
        {
            RemoveProject(entry.Value!.AsObject(), project);
        }

        ConfigProjects(resources[app]!.AsObject()).Add(JsonValue.Create(project));
    }

    public static void RemoveProject(JsonObject resource, string project)
    {
        var projects = resource["configProjects"]?.AsArray();
        var listed = projects?.FirstOrDefault(entry => entry!.ToString() == project);

        if (listed is not null)
        {
            projects!.Remove(listed);
        }
    }

    private static JsonArray ConfigProjects(JsonObject resource)
    {
        if (resource["configProjects"] is JsonArray existing)
        {
            return existing;
        }

        var created = new JsonArray();

        resource["configProjects"] = created;

        return created;
    }

    // An empty field is no key: the scripts treat a missing key and an empty one alike, and the file stays short.
    private static void SetField(JsonObject resource, string key, JsonNode? sent)
    {
        var value = Trimmed(sent);

        if (IsEmpty(key, value))
        {
            resource.Remove(key);

            return;
        }

        if (JsonNode.DeepEquals(resource[key], value))
        {
            return;
        }

        resource[key] = value!.DeepClone();
    }

    private static JsonNode? Trimmed(JsonNode? value) =>
        value is JsonValue text && text.TryGetValue<string>(out var content) ? JsonValue.Create(content.Trim()) : value;

    private static bool IsEmpty(string key, JsonNode? value) =>
        value switch
        {
            null => true,
            JsonArray array => array.Count == 0,
            JsonObject node => node.Count == 0,
            JsonValue text when text.TryGetValue<string>(out var content) => content.Length == 0,
            JsonValue flag when FlagKeys.Contains(key) && flag.TryGetValue<bool>(out var isSet) => !isSet,
            _ => false
        };

    // The existing object, or a new one added under the key (a node can't be assigned to the parent it already has).
    private static JsonObject ChildObject(JsonObject parent, string key)
    {
        if (parent[key] is JsonObject existing)
        {
            return existing;
        }

        var created = new JsonObject();

        parent[key] = created;

        return created;
    }

}
