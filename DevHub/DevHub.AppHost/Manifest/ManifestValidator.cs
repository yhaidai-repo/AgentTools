using DevHub.AppHost.Models;

namespace DevHub.AppHost.Manifest;

internal static class ManifestValidator
{
    public static IReadOnlyList<string> Validate(ProjectManifest manifest)
    {
        var problems = new List<string>();

        if (string.IsNullOrWhiteSpace(manifest.Project))
        {
            problems.Add("'project' is missing.");
        }

        problems.AddRange(ValidateHooks(manifest));
        problems.AddRange(ValidatePorts(manifest));

        foreach (var (name, resource) in manifest.Resources)
        {
            problems.AddRange(ValidateResource(manifest, name, resource));
        }

        return problems;
    }

    private static IEnumerable<string> ValidateResource(ProjectManifest manifest, string name, ResourceManifest resource)
    {
        return [
            .. ValidateBasics(manifest, name, resource),
            .. ValidateTypeFields(name, resource),
            .. ValidateHealth(name, resource),
            .. ValidateDependencies(manifest, name, resource),
            .. ValidateHookReferences(manifest, name, resource),
            .. ValidateTargets(name, resource),
        ];
    }

    private static IEnumerable<string> ValidateBasics(ProjectManifest manifest, string name, ResourceManifest resource)
    {
        if (!resource.IsRunnable && resource.ConfigProjects.Length == 0)
        {
            yield return $"Resource '{name}': it has neither a 'path' to start nor 'configProjects' to configure.";
        }

        if (resource.Repo is not null && !manifest.Repos.ContainsKey(resource.Repo))
        {
            yield return $"Resource '{name}': repo '{resource.Repo}' is not in 'repos'.";
        }
    }

    private static IEnumerable<string> ValidateTypeFields(string name, ResourceManifest resource)
    {
        var isContainer = resource.Type == ResourceType.Container;

        if (!isContainer && (resource.Mounts.Count > 0 || resource.TargetPort is not null || resource.ExtraPorts.Count > 0))
        {
            yield return $"Resource '{name}': 'mounts', 'targetPort' and 'extraPorts' are for container resources.";
        }

        if (resource.LaunchProfile is not null && resource.Type != ResourceType.Dotnet)
        {
            yield return $"Resource '{name}': 'launchProfile' is for dotnet resources.";
        }

        foreach (var mount in resource.Mounts.Where(mount => mount.Source == "" || mount.Target == ""))
        {
            yield return $"Resource '{name}': a mount needs 'source' and 'target' ({mount.Source}{mount.Target}).";
        }
    }

    private static IEnumerable<string> ValidateHealth(string name, ResourceManifest resource)
    {
        var health = resource.Health;

        if (health is null)
        {
            yield break;
        }

        if (IsPath(health.Url) && resource.Port is null && resource.LaunchProfile is null)
        {
            yield return $"Resource '{name}': a health path needs a 'port' or a 'launchProfile'.";
        }

        if (IsPath(health.Url) && (health.Log is not null || health.Process is not null || health.Tcp is not null))
        {
            yield return $"Resource '{name}': a health path cannot be combined with 'log', 'process' or 'tcp'; give a full url to combine them.";
        }
    }

    public static bool IsPath(string? url) => url is not null && url.StartsWith('/');

    private static IEnumerable<string> ValidateDependencies(ProjectManifest manifest, string name, ResourceManifest resource)
    {
        foreach (var dependency in resource.DependsOn.Where(dependency => !manifest.Resources.TryGetValue(dependency, out var found) || !found.IsRunnable))
        {
            yield return $"Resource '{name}': it depends on '{dependency}', which is not a resource that can be started.";
        }

        if (resource.DependsOn.Contains(name))
        {
            yield return $"Resource '{name}': it cannot depend on itself.";
        }
    }

    private static IEnumerable<string> ValidateHookReferences(ProjectManifest manifest, string name, ResourceManifest resource)
    {
        foreach (var hook in resource.Hooks.All.Where(hook => !manifest.Hooks.ContainsKey(hook.Name)))
        {
            yield return $"Resource '{name}': hook '{hook.Name}' is not in 'hooks'.";
        }
    }

    private static IEnumerable<string> ValidateTargets(string name, ResourceManifest resource)
    {
        foreach (var (dependency, target) in resource.Targets)
        {
            if (target.Default is not null && target.Default != TargetManifest.AutoDefault && !target.Options.ContainsKey(target.Default))
            {
                yield return $"Resource '{name}': target '{dependency}' default '{target.Default}' is not one of its options.";
            }
        }
    }

    private static IEnumerable<string> ValidateHooks(ProjectManifest manifest)
    {
        foreach (var (name, _) in manifest.Hooks.Where(hook => string.IsNullOrWhiteSpace(hook.Value?.Command)))
        {
            yield return $"Hook '{name}': 'command' is missing.";
        }

        var withoutReads = manifest.Hooks.Where(hook => hook.Value?.Reads is null).Select(hook => $"'{hook.Key}'").ToArray();

        if (withoutReads.Length > 0)
        {
            yield return $"Hook(s) {string.Join(", ", withoutReads)} without 'reads': this manifest is for the old DevHub layout; use manifest.stage4.json (every hook lists the values it reads, [] for none).";
        }
    }

    // Two resources on one port cannot run together.
    private static IEnumerable<string> ValidatePorts(ProjectManifest manifest)
    {
        var owners = manifest.Resources.SelectMany(resource => PortsOf(resource.Value).Select(port => (port, resource.Key)));

        foreach (var group in owners.GroupBy(owner => owner.port).Where(group => group.Count() > 1))
        {
            yield return $"Port {group.Key} is used by {string.Join(" and ", group.Select(owner => $"'{owner.Key}'"))}.";
        }
    }

    private static IEnumerable<int> PortsOf(ResourceManifest resource) =>
        resource.Port is { } port
            ? [port, .. resource.ExtraPorts.Values.Select(extra => extra.Port)]
            : resource.ExtraPorts.Values.Select(extra => extra.Port);
}
