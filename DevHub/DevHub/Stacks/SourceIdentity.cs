using System.Text.Json;
using System.Text.Json.Nodes;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// The identity of the sources a strict stack was built from: what the source identity hook recorded per resource
// (identity-<resource>.json), answered per repo while every source still is what was recorded.
public sealed class SourceIdentity(ScriptRunner runner)
{
    private const string Script = "DevHub/Scripts/Get-SourceIdentity.ps1";

    public async Task<Dictionary<string, string>> UnchangedAsync(ProjectStack stack, StackManifest manifest, DesiredStack desired, CancellationToken cancellationToken)
    {
        var records = ReadRecords(stack, manifest, desired).ToArray();

        if (records.Length == 0)
            return [];

        var current = await CurrentAsync(manifest, desired, records.Select(record => record.Key).Distinct(), cancellationToken);
        var isUnchanged = records.All(record => current.GetValueOrDefault(record.Key) == record.Value);

        return isUnchanged ? records.DistinctBy(record => record.Key).OrderBy(record => record.Key, StringComparer.Ordinal).ToDictionary() : [];
    }

    // Per resource with a record: its repo and the identity recorded.
    private static IEnumerable<KeyValuePair<string, string>> ReadRecords(ProjectStack stack, StackManifest manifest, DesiredStack desired) =>
        desired.Resources
            .Select(name => (Repo: manifest.Resources.GetValueOrDefault(name)?.Repo, File: Path.Combine(stack.Project.StackDir, $"identity-{name}.json")))
            .Where(record => record.Repo is not null && File.Exists(record.File))
            .Select(record => KeyValuePair.Create(record.Repo!, JsonNode.Parse(File.ReadAllText(record.File))?["repo"]?.ToString() ?? ""));

    // A source that can't be read (or left its branch) has no current identity, so nothing matches it.
    private async Task<Dictionary<string, string>> CurrentAsync(StackManifest manifest, DesiredStack desired, IEnumerable<string> repos, CancellationToken cancellationToken)
    {
        var roots = repos.ToDictionary(repo => repo, repo => desired.Repos.GetValueOrDefault(repo, manifest.Repos[repo]));
        string[] arguments = ["-Roots", JsonSerializer.Serialize(roots)];

        if (desired.Branch is not null)
            arguments = [.. arguments, "-Branch", desired.Branch];

        var output = await runner.RunScriptAsync(Script, arguments, cancellationToken);

        if (output.ExitCode != 0)
            return [];

        return JsonSerializer.Deserialize<Dictionary<string, string>>(string.Join('\n', output.Lines)) ?? [];
    }
}
