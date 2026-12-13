using System.Text.Json.Nodes;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// The files of a stack folder that belong to one run.
public static class StackFiles
{
    private const string ConfigFile = "devhub-config.json";

    public static string ConfigPath(ProjectStack stack) => Path.Combine(stack.Project.StackDir, ConfigFile);

    // The AppHost's --config: what the request set per resource and, for a strict start, the branch each resource's
    // source must be on (the source identity hook reads it).
    public static async Task WriteConfigAsync(ProjectStack stack, StackManifest manifest, DesiredStack desired, CancellationToken cancellationToken)
    {
        var config = new JsonObject();

        foreach (var resource in manifest.Resources.Values)
        {
            var entry = await EntryAsync(manifest, desired, resource, cancellationToken);

            if (entry.Count > 0)
                config[resource.Name] = entry;
        }

        Directory.CreateDirectory(stack.Project.StackDir);
        await File.WriteAllTextAsync(ConfigPath(stack), config.ToJsonString(), cancellationToken);
    }

    // Logs, identity records and worker check records of the run before must not be read as this one's.
    public static void ClearRun(ProjectStack stack)
    {
        ClearIdentities(stack);
        DeleteMatching(stack, "*.log");
        DeleteMatching(stack, "worker-check-*.json");
    }

    public static void ClearIdentities(ProjectStack stack) => DeleteMatching(stack, "identity-*.json");

    private static void DeleteMatching(ProjectStack stack, string pattern)
    {
        if (!Directory.Exists(stack.Project.StackDir))
            return;

        foreach (var file in Directory.GetFiles(stack.Project.StackDir, pattern))
            File.Delete(file);
    }

    private static async Task<JsonObject> EntryAsync(StackManifest manifest, DesiredStack desired, PlannedResource resource, CancellationToken cancellationToken)
    {
        var entry = desired.Config.TryGetValue(resource.Name, out var requested) ? JsonNode.Parse(requested.GetRawText()) as JsonObject ?? [] : [];
        var branch = desired.StrictBranch ? desired.Branch ?? await CheckedOutBranchAsync(manifest, desired, resource, cancellationToken) : null;

        if (!string.IsNullOrEmpty(branch))
            entry["strictBranch"] = branch;

        return entry;
    }

    // A strict start without a branch records the identity of what is checked out.
    private static async Task<string?> CheckedOutBranchAsync(StackManifest manifest, DesiredStack desired, PlannedResource resource, CancellationToken cancellationToken)
    {
        if (resource.Repo is null || !manifest.Repos.TryGetValue(resource.Repo, out var checkout))
            return null;

        var folder = desired.Repos.GetValueOrDefault(resource.Repo, checkout);

        if (!Directory.Exists(folder))
            return null;

        var branch = await GitCommand.RunAsync(folder, ["branch", "--show-current"], cancellationToken);

        return branch.Succeeded ? branch.Output : null;
    }
}
