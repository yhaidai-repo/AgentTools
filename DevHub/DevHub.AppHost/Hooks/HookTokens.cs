using DevHub.AppHost.Hosting;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Hooks;

// {toolDir} {manifestDir} {repoDir} {resource} {path} {launchProfile} {valuesDir} {environment} in a hook's command and arguments.
// {path} is the hook reference's path under the resource's repo, else the resource's own path; it must stay inside the repo.
internal static class HookTokens
{
    public static IReadOnlyDictionary<string, string> For(ResourceContext context, HookReference reference) =>
        new Dictionary<string, string>
        {
            ["toolDir"] = context.Host.ToolDirectory,
            ["manifestDir"] = context.ManifestDirectory,
            ["repoDir"] = context.BaseDirectory,
            ["resource"] = context.Name,
            ["path"] = PathInside(context, reference.Path ?? context.Resource.Path),
            ["launchProfile"] = context.Resource.LaunchProfile ?? "",
            ["valuesDir"] = context.Host.ValuesDirectory,
            ["environment"] = context.Host.Loaded.Environment,
        };

    public static string Expand(string text, IReadOnlyDictionary<string, string> tokens)
    {
        foreach (var (name, value) in tokens)
        {
            text = text.Replace($"{{{name}}}", value, StringComparison.Ordinal);
        }

        return text;
    }

    private static string PathInside(ResourceContext context, string relative)
    {
        var root = Path.GetFullPath(context.BaseDirectory);
        var full = Path.GetFullPath(Path.Combine(root, relative));
        var inside = full.Equals(root, StringComparison.OrdinalIgnoreCase)
            || full.StartsWith(root.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);

        return inside ? full : throw new InvalidOperationException($"Resource '{context.Name}': hook path '{relative}' is outside its repo '{root}'.");
    }
}
