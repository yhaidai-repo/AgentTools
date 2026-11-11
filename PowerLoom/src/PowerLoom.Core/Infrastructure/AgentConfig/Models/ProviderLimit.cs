namespace PowerLoom.Infrastructure.AgentConfig.Models;

// A provider whose usage limit is reached: its agents start no run before Until. Reason is what the held tasks show.
public sealed record ProviderLimit(DateTimeOffset Until, string Reason);
