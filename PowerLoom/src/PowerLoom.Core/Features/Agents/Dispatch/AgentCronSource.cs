using System.Collections.Concurrent;
using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.AgentConfig.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.Dispatch;

// Every enabled agent's schedule from AgentConfig, read fresh on every tick: saving an agent's Config is enough. An agent has no time zone of
// its own (user decision 2026-12-01: the zone is set once, in the Work hours): the agents are shared by every vault, so every schedule is read
// in the zone the vaults work in (VaultZones.AgentZoneOf: the first vault's chosen zone, else this PC's), which is how the vault review's daily
// pick-up is 21:15 the user's time (user decision 2026-11-30). A schedule that fires less
// often than hourly (a daily review) is the agent's only chance to start its open tasks, so a minute missed while PowerLoom was off is
// caught up once; a frequent one just fires again soon.
public sealed class AgentCronSource(IServiceScopeFactory scopes, TimeProvider clock, HostTimeZone host) : ICronSource
{
    private static readonly TimeSpan CatchUpBelow = TimeSpan.FromHours(1);
    private static readonly ConcurrentDictionary<string, bool> FiresOftenByCron = new();

    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var agents = await scope.ServiceProvider.GetRequiredService<AgentConfigReader>().ListAsync(cancellation);
        var scheduled = agents.Where(agent => agent.Enabled && !string.IsNullOrWhiteSpace(agent.Schedule)).ToList();
        var zone = await VaultZones.AgentZoneAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), host, cancellation);

        return scheduled.Select(agent => EntryOf(agent, zone)).ToList();
    }

    private CronEntry EntryOf(AgentSummary agent, string zone)
    {
        var isRare = !FiresOften(agent.Schedule!);

        return new CronEntry($"agent:{agent.Id}", agent.Schedule!, new DispatchAgent(agent.Id), zone, isRare ? DateTimeOffset.MinValue : null);
    }

    private bool FiresOften(string cron) => FiresOftenByCron.GetOrAdd(cron, text => CronDue.FiresMoreOftenThan(text, CatchUpBelow, clock.GetUtcNow()));
}
