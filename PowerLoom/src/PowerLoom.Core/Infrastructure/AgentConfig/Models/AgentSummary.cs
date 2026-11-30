using System.Text.Json;

namespace PowerLoom.Infrastructure.AgentConfig.Models;

// The part of an agent's definition (the AgentConfig module's `agent_config.agent` row) the host reads: whether and
// when it runs, who follows it, what it waits for, the options its code reads (e.g. the vault review's staleDays), and
// the integrations switched on in its Config, the provider of its model (whose usage limit holds it) and the IANA time zone its
// schedule is read in (null: UTC, or for the vault review the zone of the vaults, see VaultReviewTime).
public sealed record AgentSummary(
    string Id,
    string Label,
    bool Enabled,
    string? Schedule,
    IReadOnlyList<string> WaitFor,
    IReadOnlyList<string> Handles,
    bool WebAccess,
    int TimeoutMinutes,
    int BatchSize,
    JsonElement Options,
    decimal DailyBudgetUsd,
    IReadOnlyList<string> Integrations,
    string Provider = "",
    string? ScheduleTimeZone = null)
{
    // The failed attempts after which a task of this agent is blocked (the agent-runner reads the same option).
    public int MaxFailures => Options.TryGetProperty("maxFailures", out var option) && option.ValueKind == JsonValueKind.Number && option.TryGetInt32(out var max)
        ? max
        : AgentSummaryDefaults.MaxFailures;
}
