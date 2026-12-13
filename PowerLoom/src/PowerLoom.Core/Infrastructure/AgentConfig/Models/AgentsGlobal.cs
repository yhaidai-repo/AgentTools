namespace PowerLoom.Infrastructure.AgentConfig.Models;

// The module's global switches: the kill switch, the pause until a time, the daily cap, and the providers whose usage
// limit is reached (only their agents wait; the others keep running).
public sealed record AgentsGlobal(bool Paused, DateTimeOffset? PausedUntil, decimal DailyBudgetUsd, IReadOnlyDictionary<string, ProviderLimit>? ProviderLimits = null)
{
    public bool IsPaused(DateTimeOffset now) => Paused || (PausedUntil is not null && PausedUntil > now);

    public ProviderLimit? LimitOf(string provider, DateTimeOffset now) =>
        ProviderLimits is not null && ProviderLimits.TryGetValue(provider, out var limit) && limit.Until > now ? limit : null;

    public IReadOnlyDictionary<string, ProviderLimit> LimitedProviders(DateTimeOffset now) =>
        ProviderLimits is null ? new Dictionary<string, ProviderLimit>() : ProviderLimits.Where(entry => entry.Value.Until > now).ToDictionary(entry => entry.Key, entry => entry.Value);
}
