using System.Text.Json.Nodes;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub;

// The runnable services of the project's manifest.json, read on every call so edits apply without a restart; where each
// answers on this PC is its "<app>-url" in values.local.json.
public sealed class ServiceCatalog(DevSecretsFiles files)
{
    public IReadOnlyList<ServiceInfo> GetServices()
    {
        var local = files.ReadValues("local") ?? [];

        return files.ReadServices()
            .Where(service => ManifestResources.IsStartable(service.Value!.AsObject()))
            .Select(service => ToServiceInfo(service.Key, service.Value!.AsObject(), local))
            .OrderBy(service => service.Name, StringComparer.Ordinal)
            .ToList();
    }

    public string[] FindUnknown(IEnumerable<string> names)
    {
        var known = GetServices().Select(service => service.Name).ToHashSet(StringComparer.Ordinal);

        return names.Where(name => !known.Contains(name)).ToArray();
    }

    private static ServiceInfo ToServiceInfo(string name, JsonObject resource, JsonObject local) =>
        new(
            name,
            ManifestResources.Text(resource, "note"),
            local[$"{name}-url"]?.ToString(),
            resource["consumesBus"]?.GetValue<bool>() ?? false,
            resource["configurable"]?.AsArray().Select(entry => entry!.ToString()).ToArray() ?? []
        );
}
