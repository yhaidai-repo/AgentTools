namespace DevSecrets.DevHub.Models;

// One service of GET /stack. Log and ErrorLog are null: logs are read with GET /stack/logs. Workers: the background
// workers the stack's config enabled (null for a service without a worker configuration). WorkersSeen: the workers the
// host's worker check saw start; WorkerCheck: its verdict (starting, verified, ok, failed: <reason>).
public sealed record ServiceStatus(
    string Name,
    bool Running,
    string? Url,
    string? Log,
    string? ErrorLog,
    string[]? Workers,
    string State,
    string? Health,
    IReadOnlyDictionary<string, string> Targets,
    string[]? WorkersSeen = null,
    string? WorkerCheck = null
);
