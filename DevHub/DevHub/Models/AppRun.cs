namespace DevSecrets.DevHub.Models;

// How an app starts (the manifest resource); Kind is set for a container.
public sealed record AppRun(
    string? Kind,
    string? Project,
    string? LaunchProfile,
    string? ReadyLog,
    string? ReadyProcess,
    string? ManagementUrl,
    IReadOnlyDictionary<string, string> RequiresEnv
);
