using System.Text.Json;
using Microsoft.Extensions.Configuration;

namespace DevHub.AppHost.Manifest;

// Where the AppHost finds its inputs: --manifest or DEVHUB_MANIFEST, --values-env or DEVHUB_ENV, --values-dir,
// DEVHUB_VALUES_DIR or DEV_SECRETS_VALUES_DIR, --config or DEVHUB_CONFIG (a JSON file with one object per resource), --tool-dir or DEVHUB_TOOL_DIR
// and --repos or DEVHUB_REPOS (a JSON object of repo name to folder).
internal static class ManifestLocation
{
    public static string Manifest(IConfiguration configuration)
    {
        var path = Setting(configuration, "manifest", "DEVHUB_MANIFEST");

        if (string.IsNullOrWhiteSpace(path))
        {
            throw new InvalidOperationException("No manifest given. Pass --manifest <file> or set DEVHUB_MANIFEST.");
        }

        return Path.GetFullPath(path);
    }

    public static string? Environment(IConfiguration configuration) => Setting(configuration, "values-env", "DEVHUB_ENV");

    // No default folder: a guessed one could be the wrong store.
    public static string ValuesFolder(IConfiguration configuration, Func<string, string?> environment)
    {
        string?[] configured = [configuration["values-dir"], environment("DEVHUB_VALUES_DIR"), environment("DEV_SECRETS_VALUES_DIR")];

        return configured.FirstOrDefault(folder => !string.IsNullOrWhiteSpace(folder))
            ?? throw new InvalidOperationException("No dev-secrets store configured: pass --values-dir <folder> or set DEV_SECRETS_VALUES_DIR to your store folder (PowerLoom's installer does it).");
    }

    public static bool ValidateOnly(IConfiguration configuration) => configuration["validate"] is not null;

    // A bare --validate would take the next argument as its value: give it one.
    public static string[] WithValidateValue(IEnumerable<string> args) =>
        [.. args.Select(argument => argument == "--validate" ? "--validate=true" : argument)];

    public static string? ResourceConfig(IConfiguration configuration) => Setting(configuration, "config", "DEVHUB_CONFIG");

    // The folder of the scripts hooks may use. Without a setting it is the folder above the AppHost project.
    public static string ToolFolder(IConfiguration configuration, string appHostDirectory)
    {
        var setting = Setting(configuration, "tool-dir", "DEVHUB_TOOL_DIR");

        return Path.GetFullPath(string.IsNullOrWhiteSpace(setting) ? Path.Combine(appHostDirectory, "..") : setting);
    }

    // Folders that replace the manifest's for this run: a branch's worktree or an imported commit instead of the checkout.
    public static IReadOnlyDictionary<string, string> RepoOverrides(IConfiguration configuration)
    {
        var json = Setting(configuration, "repos", "DEVHUB_REPOS");

        if (string.IsNullOrWhiteSpace(json))
        {
            return new Dictionary<string, string>();
        }

        return JsonSerializer.Deserialize<Dictionary<string, string>>(json) ?? [];
    }

    private static string? Setting(IConfiguration configuration, string argument, string variable) =>
        configuration[argument] ?? System.Environment.GetEnvironmentVariable(variable);
}
