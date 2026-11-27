using System.Text.RegularExpressions;
using DevSecrets.DevHub.Config;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// Why a start request is refused, if it is.
public sealed partial class StackRequestValidator(DevSecretsFiles files)
{
    public HubResult? Refusal(StackManifest manifest, StartStackRequest request)
    {
        if (request.Services is not { Length: > 0 })
            return HubResult.Invalid("Pass at least one service (GET /services lists them).");

        var unknown = request.Services.Where(name => !manifest.Resources.ContainsKey(name)).ToArray();

        if (unknown.Length > 0)
            return HubResult.Invalid($"Unknown service(s): {string.Join(", ", unknown)}. GET /services lists them.");

        // Passed to git as an argument: a value starting with '-' would be read as an option.
        if (!string.IsNullOrEmpty(request.Branch) && !BranchName().IsMatch(request.Branch))
            return HubResult.Invalid($"Invalid branch name: {request.Branch}");

        return EnvironmentRefusal(request.Environment) ?? ConfigRefusal(manifest, request);
    }

    // Config is keyed by a service in the stack that takes one; what it holds is the service's hook to check.
    private static HubResult? ConfigRefusal(StackManifest manifest, StartStackRequest request)
    {
        var refused = (request.Config?.Keys ?? Enumerable.Empty<string>())
            .Where(name => !request.Services.Contains(name) || manifest.Resources[name].Configurable.Length == 0)
            .ToArray();

        if (refused.Length > 0)
            return HubResult.Invalid($"Config for service(s) not in the stack or not configurable: {string.Join(", ", refused)}. GET /services shows what each takes.");

        return null;
    }

    // An environment is a values file.
    private HubResult? EnvironmentRefusal(string? environment)
    {
        if (string.IsNullOrEmpty(environment) || files.ValuesFileNames().Contains(environment))
            return null;

        return HubResult.Invalid($"Unknown environment {environment}: one of {string.Join(", ", files.ValuesFileNames())}.");
    }

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._/-]*$")]
    private static partial Regex BranchName();
}
