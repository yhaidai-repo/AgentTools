using DevHub.AppHost.Models;
using DevHub.AppHost.Values;

namespace DevHub.AppHost.Manifest;

// Turns the map.json settings of a resource's configuration projects into environment variables.
// A value name is read from the run's environment. A call to another resource ("@orders.url") is read from the local
// values while that resource runs here and from the run's environment otherwise: it becomes a switchable target.
// The resource's own link (its inbound key) is always the local one.
internal static class ConfigMapping
{
    public const string LocalEnvironment = "local";

    public static ResourceManifest Apply(
        string name, ResourceManifest resource, MapFile map, IReadOnlySet<string> resourceNames, string environment)
    {
        if (resource.ConfigProjects.Length == 0)
        {
            return resource;
        }

        var env = new Dictionary<string, string>();
        var calls = new Dictionary<string, Dictionary<string, string>>();

        foreach (var (variable, raw) in ReadSettings(name, resource, map))
        {
            Place(name, variable, raw, resourceNames, env, calls);
        }

        return resource with
        {
            Env = Merge(env, resource.Env),
            Targets = Merge(ToTargets(calls, environment), resource.Targets),
        };
    }

    // .NET reads "A__B" from the environment as the configuration key "A:B".
    public static string ToVariable(string key) => key.Replace(":", "__");

    private static Dictionary<string, string> ReadSettings(string name, ResourceManifest resource, MapFile map)
    {
        var settings = new Dictionary<string, string>();

        foreach (var project in resource.ConfigProjects)
        {
            AddProject(name, project, ProjectSettings(name, project, map), settings);
        }

        return settings;
    }

    private static Dictionary<string, string> ProjectSettings(string name, string project, MapFile map) =>
        map.Projects.TryGetValue(project, out var settings)
            ? settings
            : throw new InvalidOperationException($"Resource '{name}': project '{project}' is not in map.json.");

    // One environment holds every project of the resource, so two projects must not read different things into one variable.
    private static void AddProject(string name, string project, Dictionary<string, string> projectSettings, Dictionary<string, string> settings)
    {
        foreach (var (key, raw) in projectSettings)
        {
            var variable = ToVariable(key);

            if (settings.TryGetValue(variable, out var existing) && existing != raw)
            {
                throw new InvalidOperationException($"Resource '{name}': '{key}' of {project} differs from another project of the same resource; one environment cannot hold both.");
            }

            settings[variable] = raw;
        }
    }

    private static void Place(
        string name, string variable, string raw, IReadOnlySet<string> resourceNames,
        Dictionary<string, string> env, Dictionary<string, Dictionary<string, string>> calls)
    {
        var call = Call.Parse(raw);

        if (call is null)
        {
            env[variable] = ValuesReference.Of(raw);

            return;
        }

        if (call.Service == name)
        {
            env[variable] = ValuesReference.Of(call.ValueName, LocalEnvironment);

            return;
        }

        if (!resourceNames.Contains(call.Service))
        {
            throw new InvalidOperationException($"Resource '{name}': '{raw}' calls '{call.Service}', which is not a resource of the manifest.");
        }

        AddCall(calls, call, variable);
    }

    private static void AddCall(Dictionary<string, Dictionary<string, string>> calls, Call call, string variable)
    {
        if (!calls.TryGetValue(call.Service, out var variables))
        {
            calls[call.Service] = variables = [];
        }

        variables[variable] = call.ValueName;
    }

    private static Dictionary<string, TargetManifest> ToTargets(Dictionary<string, Dictionary<string, string>> calls, string environment) =>
        calls.ToDictionary(call => call.Key, call => ToTarget(call.Value, environment));

    // Two options (local and the run's environment) unless the run is local anyway. The default is "auto": a call goes to
    // the local resource while it is started in this AppHost and to the environment otherwise, like the old -Local routing.
    // A switch command overrides it either way.
    private static TargetManifest ToTarget(Dictionary<string, string> variables, string environment)
    {
        var options = new Dictionary<string, Dictionary<string, string>>
        {
            [LocalEnvironment] = variables.ToDictionary(variable => variable.Key, variable => ValuesReference.Of(variable.Value, LocalEnvironment)),
        };

        if (environment != LocalEnvironment)
        {
            options[environment] = variables.ToDictionary(variable => variable.Key, variable => ValuesReference.Of(variable.Value));
        }

        return new TargetManifest { Default = environment == LocalEnvironment ? LocalEnvironment : TargetManifest.AutoDefault, Options = options };
    }

    private static Dictionary<TKey, TValue> Merge<TKey, TValue>(Dictionary<TKey, TValue> generated, Dictionary<TKey, TValue> explicitEntries)
        where TKey : notnull
    {
        var merged = new Dictionary<TKey, TValue>(generated);

        foreach (var (key, value) in explicitEntries)
        {
            merged[key] = value;
        }

        return merged;
    }
}
