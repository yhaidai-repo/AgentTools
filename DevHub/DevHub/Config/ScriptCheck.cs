using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;
using System.Text.Json;

namespace DevSecrets.DevHub.Config;

// Use-DevSecrets.ps1 -All -Check: the scripts' own validation of every project with one values file, on the real
// the project's manifest.json and map.json or on a candidate copy (DEV_SECRETS_STORE_DIR).
public sealed class ScriptCheck(ScriptRunner runner, IOptions<DevHubOptions> options)
{
    private const string CheckScript = "Use-DevSecrets.ps1";
    private const string StoreDirVariable = "DEV_SECRETS_STORE_DIR";
    private const string ValuesDirVariable = "DEV_SECRETS_VALUES_DIR";

    private static readonly JsonSerializerOptions ScriptJson = new() { PropertyNameCaseInsensitive = true };

    public async Task<IReadOnlyList<string>> ErrorsAsync(string valuesFile, string? storeDir, CancellationToken cancellationToken)
    {
        var environment = EnvironmentFor(storeDir ?? options.Value.ProjectDir);
        var output = await runner.RunScriptAsync(CheckScript, ["-All", "-Check", "-Values", valuesFile], cancellationToken, environment);
        var text = string.Join('\n', output.Lines);

        if (output.ExitCode != 0)
            return [$"{CheckScript} -Check failed: {text}"];

        return JsonSerializer.Deserialize<CheckOutput>(text, ScriptJson)?.Problems ?? [];
    }

    // The same store for the check of the real files and of a candidate copy: only the project's folder differs.
    private Dictionary<string, string> EnvironmentFor(string projectFolder)
    {
        var environment = new Dictionary<string, string>();

        if (options.Value.HasValuesDir)
        {
            environment[ValuesDirVariable] = options.Value.ValuesDir;
        }

        if (!string.IsNullOrWhiteSpace(projectFolder))
        {
            environment[StoreDirVariable] = projectFolder;
        }

        return environment;
    }
}
