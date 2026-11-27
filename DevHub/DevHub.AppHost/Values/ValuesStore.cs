using System.Collections.Concurrent;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Values;

// A manifest string starting with "@values:" names a value. Each one becomes a secret parameter that Aspire masks
// and reads only when a resource starts, so the secret is not in the app model.
internal sealed class ValuesStore(ValuesFiles files, string environment)
{
    private const string Placeholder = "<fill-me>";

    private readonly ConcurrentDictionary<string, IReadOnlyDictionary<string, string>> loaded = [];
    private readonly Dictionary<string, ParameterResource> parameters = [];

    public string Environment => environment;

    public void Register(IDistributedApplicationBuilder builder, ProjectManifest manifest)
    {
        foreach (var reference in ReferencedValues(manifest).Distinct())
        {
            parameters[ParameterName(reference)] = builder
                .AddParameter(ParameterName(reference), () => Read(reference), secret: true).Resource;
        }
    }

    // A plain string, or the secret parameter for an "@values:" reference.
    public object Resolve(string raw) =>
        ValuesReference.IsReference(raw) ? parameters[ParameterName(ValuesReference.Parse(raw))] : raw;

    // The value itself, for what is no secret (a health URL).
    public string ReadText(string raw) => ValuesReference.IsReference(raw) ? Read(ValuesReference.Parse(raw)) : raw;

    private string ParameterName(ValuesReference reference) => $"value-{reference.Environment ?? environment}-{reference.Name}";

    private string Read(ValuesReference reference)
    {
        var values = ValuesOf(reference.Environment ?? environment);

        if (!values.TryGetValue(reference.Name, out var value) || string.IsNullOrWhiteSpace(value) || value == Placeholder)
        {
            throw new InvalidOperationException($"Value '{reference.Name}' is not set in the values of environment '{reference.Environment ?? environment}'.");
        }

        return value;
    }

    private IReadOnlyDictionary<string, string> ValuesOf(string name) => loaded.GetOrAdd(name, files.Read);

    private static IEnumerable<ValuesReference> ReferencedValues(ProjectManifest manifest)
    {
        var settings = manifest.Resources.Values.Where(resource => resource.IsRunnable).SelectMany(resource => resource.Env.Values.Concat(TargetValues(resource)));

        return settings.Where(ValuesReference.IsReference).Select(ValuesReference.Parse);
    }

    private static IEnumerable<string> TargetValues(ResourceManifest resource)
    {
        return resource.Targets.Values.SelectMany(target =>
            target.Common.Values.Concat(target.Options.Values.SelectMany(option => option.Values)));
    }
}
