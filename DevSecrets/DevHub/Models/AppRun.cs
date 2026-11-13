namespace DevSecrets.DevHub.Models;

// How the stack runner starts an app (the manifest resource); Kind is set for a container (RabbitMQ, Redis).
public sealed record AppRun(
    string? Kind,
    string? Project,
    string? LaunchProfile,
    string? ReadyLog,
    string? ReadyProcess,
    string? ManagementUrl,
    IReadOnlyDictionary<string, string> RequiresEnv
);
