using System.Text.Json;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.AppHosts;

// What an AppHost start is told: where its inputs are, never a secret value (the AppHost reads those itself and keeps
// them as secret parameters).
public static class AppHostEnvironment
{
    public static Dictionary<string, string> For(ProjectContext project, DesiredStack desired, DevHubOptions options, string configFile)
    {
        var environment = new Dictionary<string, string>
        {
            ["DEVHUB_MANIFEST"] = Path.Combine(project.Directory, "manifest.json"),
            ["DEVHUB_VALUES_DIR"] = options.ValuesDir,
            ["DEVHUB_TOOL_DIR"] = options.ScriptsDir,
            ["DEVHUB_CONFIG"] = configFile,

            // The hooks are DevSecrets scripts: they keep their files with this stack and read this project.
            ["LOCAL_STACK_DIR"] = project.StackDir,
            ["DEV_SECRETS_STORE_DIR"] = project.Directory,
            ["DEV_SECRETS_VALUES_DIR"] = options.ValuesDir,
            ["NO_COLOR"] = "1",
            ["ASPIRE_CLI_TELEMETRY_OPTOUT"] = "true"
        };

        // An empty environment or repo list would be read as a setting: leave it out.
        if (!string.IsNullOrEmpty(desired.Environment))
            environment["DEVHUB_ENV"] = desired.Environment;

        if (desired.Repos.Count > 0)
            environment["DEVHUB_REPOS"] = JsonSerializer.Serialize(desired.Repos);

        return environment;
    }
}
