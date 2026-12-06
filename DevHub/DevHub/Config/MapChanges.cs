using DevSecrets.DevHub.Models;
using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.Config;

// Changes to a candidate map.json: projects and their settings.
public static class MapChanges
{
    // A map without "projects" gets the key when a change needs it, as a manifest gets its "resources".
    public static JsonObject Projects(JsonObject map)
    {
        if (map["projects"] is JsonObject existing)
        {
            return existing;
        }

        var created = new JsonObject();

        map["projects"] = created;

        return created;
    }

    // Before a change is compared with the file it came from: a read of an absent "projects" is not a change.
    public static void EnsureProjects(JsonObject map) => Projects(map);

    public static bool HasContent(JsonObject map) => Projects(map).Count > 0 || map["repos"] is not null;

    public static bool HasProject(JsonObject map, string project) => Projects(map).ContainsKey(project);

    public static void AddProject(JsonObject map, string project)
    {
        if (!HasProject(map, project))
            Projects(map)[project] = new JsonObject();
    }

    public static void RemoveProject(JsonObject map, string project) => Projects(map).Remove(project);

    public static void SetSetting(JsonObject map, string project, string key, string value) => Projects(map)[project]![key] = value;

    public static bool RemoveSetting(JsonObject map, string project, string key) => Projects(map)[project]!.AsObject().Remove(key);

    // The map.json text of a setting: a value name, or a call "@service.part" (instance 2+ adds "-2": billing-url-2).
    public static string SettingValue(SaveSettingRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Service))
            return request.ValueName!.Trim();

        var instance = request.Instance is > 1 ? $"-{request.Instance}" : "";

        return $"@{request.Service.Trim()}.{request.Part!.Trim()}{instance}";
    }

    // "project: key" of every setting that calls this app.
    public static string[] ReferencesTo(JsonObject map, string app) =>
        Projects(map)
            .SelectMany(project => project.Value!.AsObject().Select(setting => (Project: project.Key, setting.Key, Value: setting.Value!.ToString())))
            .Where(setting => ServiceReference.Parse(setting.Value)?.Service == app)
            .Select(setting => $"{setting.Project}: {setting.Key}")
            .ToArray();
}
