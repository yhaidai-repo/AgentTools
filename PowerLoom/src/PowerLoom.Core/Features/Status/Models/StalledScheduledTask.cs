namespace PowerLoom.Features.Status.Models;

// An open task a schedule made that no agent has started yet.
public sealed record StalledScheduledTask(string Id, string Kind, string Vault, DateTimeOffset CreatedAt);
