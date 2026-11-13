using System.Text.Json.Nodes;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Config;

// Changes to the resources of a candidate manifest.json ("apps" in the UI). A new resource's keys come in a fixed order; a
// changed one keeps the order of its keys, and fields the form doesn't know (hooks, health url, ports) stay.
public static class AppChanges
{
    private static readonly string[] RunKeys = ["repo", "path", "launchProfile", "port", "health", "requiresEnv"];

    public static void Apply(JsonObject resources, string name, SaveAppRequest request)
    {
        var resource = ChildObject(resources, name);

        SetText(resource, "type", resource["type"]?.ToString() ?? ManifestResources.DotnetType);
        SetText(resource, "note", request.Note);
        SetFlag(resource, "consumesBus", request.ConsumesBus);
        resource["configProjects"] = new JsonArray([.. (request.Projects ?? []).Select(project => JsonValue.Create(project))]);

        if (!ManifestResources.IsContainer(resource))
        {
            ApplyRun(resource, name, request.Run);
        }
    }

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

    private static void ApplyRun(JsonObject resource, string name, SaveRunRequest? request)
    {
        if (request is null)
        {
            foreach (var key in RunKeys)
            {
                resource.Remove(key);
            }

            return;
        }

        var repo = request.Project?.Split('/', 2)[0];
        var path = request.Project?.Split('/', 2).ElementAtOrDefault(1);

        SetText(resource, "repo", repo);
        SetText(resource, "path", path);
        SetText(resource, "launchProfile", request.LaunchProfile);
        ApplyHealth(resource, name, request);
        SetEnvironment(resource, request.RequiresEnv);
    }

    // Ready by its log line, else by its local URL (the named value "<app>-url") and a process when one is named.
    private static void ApplyHealth(JsonObject resource, string name, SaveRunRequest request)
    {
        var health = ChildObject(resource, "health");

        SetText(health, "log", request.ReadyLog);
        SetText(health, "process", request.ReadyProcess);

        if (string.IsNullOrWhiteSpace(request.ReadyLog) && health["url"] is null)
        {
            health["url"] = $"@values:local:{name}-url";
            health["anyResponse"] = true;
        }

        if (health.Count == 0)
        {
            resource.Remove("health");
        }
    }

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

    private static void SetEnvironment(JsonObject resource, Dictionary<string, string>? variables)
    {
        if (variables is not { Count: > 0 })
        {
            resource.Remove("requiresEnv");

            return;
        }

        resource["requiresEnv"] = new JsonObject(variables.Select(variable => KeyValuePair.Create(variable.Key, (JsonNode?) JsonValue.Create(variable.Value))));
    }

    // An empty field is no key: the scripts treat a missing key and an empty one alike, and the file stays short.
    private static void SetText(JsonObject node, string key, string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            node.Remove(key);

            return;
        }

        node[key] = value.Trim();
    }

    // Only consumers carry the flag.
    private static void SetFlag(JsonObject node, string key, bool value)
    {
        if (!value)
        {
            node.Remove(key);

            return;
        }

        node[key] = true;
    }
}
