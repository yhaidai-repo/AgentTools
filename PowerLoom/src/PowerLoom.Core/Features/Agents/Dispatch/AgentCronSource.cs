using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.AgentConfig.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Agents.Dispatch;

// Every enabled agent's schedule from AgentConfig, read fresh on every tick: saving an agent's Config is enough. A schedule that
// fires less often than hourly is the agent's only chance to start its open tasks for that long, so a minute missed while PowerLoom
// was off is caught up once; an hourly or more frequent one just fires again soon.
public sealed class AgentCronSource(IServiceScopeFactory scopes, TimeProvider clock) : ICronSource
{
    private static readonly TimeSpan HourlyGap = TimeSpan.FromHours(1);
    private static readonly TimeSpan OneMinute = TimeSpan.FromMinutes(1);

    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var agents = await scope.ServiceProvider.GetRequiredService<AgentConfigReader>().ListAsync(cancellation);

        return agents.Where(agent => agent.Enabled && !string.IsNullOrWhiteSpace(agent.Schedule)).Select(EntryOf).ToList();
    }

    private CronEntry EntryOf(AgentSummary agent)
    {
        var isRare = !CronDue.FiresMoreOftenThan(agent.Schedule!, HourlyGap + OneMinute, clock.GetUtcNow());

        return new CronEntry($"agent:{agent.Id}", agent.Schedule!, new DispatchAgent(agent.Id), CatchUpFrom: isRare ? DateTimeOffset.MinValue : null);
    }
}
