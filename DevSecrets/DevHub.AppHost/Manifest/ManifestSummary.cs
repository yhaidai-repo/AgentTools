using DevHub.AppHost.Models;

namespace DevHub.AppHost.Manifest;

// What a manifest would run, one line per resource. Names, types, ports and dependencies only: no values.
internal static class ManifestSummary
{
    public static string Describe(LoadedManifest loaded)
    {
        var lines = loaded.Manifest.Resources.OrderBy(resource => resource.Key, StringComparer.Ordinal).Select(Line);

        return $"OK {loaded.Manifest.Project} ({loaded.Environment}): {loaded.Manifest.Resources.Count} resources{Environment.NewLine}{string.Join(Environment.NewLine, lines)}";
    }

    private static string Line(KeyValuePair<string, ResourceManifest> entry)
    {
        var resource = entry.Value;
        var configured = resource.IsRunnable ? "" : " (configuration only)";
        var port = resource.Port is { } number ? $" :{number}" : "";
        var dependsOn = resource.DependsOn.Length > 0 ? $" after {string.Join(",", resource.DependsOn)}" : "";
        var targets = resource.Targets.Count > 0 ? $" switch {string.Join(",", resource.Targets.Keys.Order())}" : "";

        return $"  {entry.Key} [{resource.Type.ToString().ToLowerInvariant()}]{configured}{port}{dependsOn}{targets}";
    }
}
