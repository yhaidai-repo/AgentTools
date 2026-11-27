namespace DevSecrets.DevHub.Models;

// One service of GET /stack. Log and ErrorLog are null: logs are read with GET /stack/logs. Workers: the background
// workers the stack's config enabled (null for a service without a worker configuration).
public sealed record ServiceStatus(
    string Name,
    bool Running,
    string? Url,
    string? Log,
    string? ErrorLog,
    string[]? Workers,
    string State,
    string? Health,
    IReadOnlyDictionary<string, string> Targets
);
