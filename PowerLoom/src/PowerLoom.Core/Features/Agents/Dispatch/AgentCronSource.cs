using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.AgentConfig.Models;
using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Features.Agents.Dispatch;

// Every enabled agent's schedule from AgentConfig, read fresh on every tick: saving an agent's Config is enough. A schedule that
// fires less often than hourly (a daily review) is the agent's only chance to start its open tasks, so a minute missed while PowerLoom
// was off is caught up once; a frequent one just fires again soon.
public sealed class AgentCronSource(IServiceScopeFactory scopes, TimeProvider clock) : ICronSource
{
    private static readonly TimeSpan CatchUpBelow = TimeSpan.FromHours(1);

    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var agents = await scope.ServiceProvider.GetRequiredService<AgentConfigReader>().ListAsync(cancellation);

        return agents.Where(agent => agent.Enabled && !string.IsNullOrWhiteSpace(agent.Schedule)).Select(EntryOf).ToList();
    }

    private CronEntry EntryOf(AgentSummary agent)
    {
        var isRare = !CronDue.FiresMoreOftenThan(agent.Schedule!, CatchUpBelow, clock.GetUtcNow());

        return new CronEntry($"agent:{agent.Id}", agent.Schedule!, new DispatchAgent(agent.Id), CatchUpFrom: isRare ? DateTimeOffset.MinValue : null);
    }
}
