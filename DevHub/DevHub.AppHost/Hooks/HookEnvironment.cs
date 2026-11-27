using System.Collections.Concurrent;

namespace DevHub.AppHost.Hooks;

// Environment variables a hook hands to the resource it prepares: it prints "devhub-env: NAME=VALUE".
// They are collected before each start and are part of the resource's environment when it starts.
internal sealed class HookEnvironment
{
    public const string Marker = "devhub-env:";

    private readonly ConcurrentDictionary<string, ConcurrentDictionary<string, string>> variables = [];

    public IReadOnlyDictionary<string, string> For(string resource) =>
        variables.TryGetValue(resource, out var found) ? found : new Dictionary<string, string>();

    public void Clear(string resource) => variables.TryRemove(resource, out _);

    // The variable name of an announcing line, for a log that must not show the value.
    public static string NameOf(string line)
    {
        var assignment = line[Marker.Length..].Trim();

        return assignment[..assignment.IndexOf('=')];
    }

    // True when the line was such an announcement.
    public bool TryCollect(string resource, string line)
    {
        if (!line.StartsWith(Marker, StringComparison.Ordinal))
        {
            return false;
        }

        var assignment = line[Marker.Length..].Trim();
        var separator = assignment.IndexOf('=');

        if (separator <= 0)
        {
            return false;
        }

        variables.GetOrAdd(resource, _ => [])[assignment[..separator]] = assignment[(separator + 1)..];

        return true;
    }
}
