namespace PowerLoom.Features.Flows.Models;

// A flow with the Schedule trigger, as the tick reads it (internal: not part of the API); `Schedule` is the stored JSON (null when the row has none).
public sealed record ScheduledFlow(string Id, string Vault, string Name, string? Schedule, DateTime UpdatedAt);
