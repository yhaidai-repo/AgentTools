namespace DevSecrets.DevHub.Models;

// GET /stack: DevHub's operation on a project plus what its AppHost runs.
public sealed record StackStatus(
    StackPhase Phase,
    bool Running,
    string[] RequestedServices,
    string? Branch,
    string? Environment,
    DateTimeOffset? StartedAt,
    DateTimeOffset? ExpiresAt,
    int? ExitCode,
    string? Owner,
    ServiceStatus[] Services,
    IReadOnlyList<string> Output,
    Dictionary<string, string>? BuildIdentity,
    bool StrictBranch,
    string Project
);
