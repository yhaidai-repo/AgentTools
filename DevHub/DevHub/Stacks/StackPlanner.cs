using System.Text.Json;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// What a stack should run for a start request, on top of what it ran before.
public static class StackPlanner
{
    // The services with everything they depend on, each after what it depends on (the bus and the cache come this way).
    public static string[] Closure(StackManifest manifest, IEnumerable<string> services)
    {
        var ordered = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);

        foreach (var service in services)
            AddWithDependencies(manifest, service, seen, ordered);

        return [.. ordered];
    }

    // A restart keeps the services, switch choices and configuration of the stack it replaces.
    public static DesiredStack Plan(StackManifest manifest, StartStackRequest request, DesiredStack? previous)
    {
        var requested = (previous?.Requested ?? []).Union(request.Services).ToArray();

        return new DesiredStack
        {
            Branch = NoneWhenEmpty(request.Branch),
            Environment = NoneWhenEmpty(request.Environment),
            StrictBranch = request.StrictBranch,
            Sources = request.Sources ?? [],
            Checkouts = request.Checkouts ?? [],
            Config = Merge(previous?.Config, request.Config),
            Requested = requested,
            Resources = Closure(manifest, requested),
            Switches = previous?.Switches ?? []
        };
    }

    // Another branch, profile, imported commit or configuration needs a restarted AppHost. A start that names a checkout
    // (or leaves one) always does: what the folder holds may have changed since it was copied.
    public static bool IsAnotherPlace(DesiredStack desired, StartStackRequest request) =>
        desired.Checkouts.Count > 0
        || request.Checkouts is { Count: > 0 }
        || desired.Branch != NoneWhenEmpty(request.Branch)
        || desired.Environment != NoneWhenEmpty(request.Environment)
        || desired.StrictBranch != request.StrictBranch
        || !Names(desired.Sources).SetEquals(Names(request.Sources ?? []))
        || ChangesConfig(desired.Config, request.Config);

    private static void AddWithDependencies(StackManifest manifest, string name, HashSet<string> seen, List<string> ordered)
    {
        if (!manifest.Resources.TryGetValue(name, out var resource) || !seen.Add(name))
            return;

        foreach (var dependency in resource.DependsOn)
            AddWithDependencies(manifest, dependency, seen, ordered);

        ordered.Add(name);
    }

    private static string? NoneWhenEmpty(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

    private static Dictionary<string, JsonElement> Merge(Dictionary<string, JsonElement>? previous, Dictionary<string, JsonElement>? requested)
    {
        var merged = new Dictionary<string, JsonElement>(previous ?? []);

        foreach (var (service, config) in requested ?? [])
            merged[service] = config.Clone();

        return merged;
    }

    private static HashSet<string> Names(IEnumerable<StackSource> sources) =>
        sources.Select(source => $"{source.Repo}@{source.Sha}").ToHashSet(StringComparer.OrdinalIgnoreCase);

    // A request that names no configuration keeps the stack's.
    private static bool ChangesConfig(Dictionary<string, JsonElement> current, Dictionary<string, JsonElement>? requested) =>
        requested?.Any(entry => !current.TryGetValue(entry.Key, out var existing) || !JsonElement.DeepEquals(existing, entry.Value)) ?? false;
}
