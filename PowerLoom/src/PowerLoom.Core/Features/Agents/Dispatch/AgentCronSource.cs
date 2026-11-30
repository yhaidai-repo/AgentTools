using PowerLoom.Features.Vaults.Add;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.AgentConfig.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.Dispatch;

// Every enabled agent's schedule from AgentConfig, read fresh on every tick: saving an agent's Config is enough. A schedule is read in the
// agent's own time zone, UTC without one; the vault review, without one of its own, in the zone of the vaults (user decision 2026-11-30:
// its daily pick-up is 21:15 the user's time; a vault with no zone of its own has this PC's, 2026-12-01). A schedule that fires less
// often than hourly (a daily review) is the agent's only chance to start its open tasks, so a minute missed while PowerLoom was off is
// caught up once; a frequent one just fires again soon.
public sealed class AgentCronSource(IServiceScopeFactory scopes, TimeProvider clock, HostTimeZone host) : ICronSource
{
    private static readonly TimeSpan CatchUpBelow = TimeSpan.FromHours(1);

    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var agents = await scope.ServiceProvider.GetRequiredService<AgentConfigReader>().ListAsync(cancellation);
        var scheduled = agents.Where(agent => agent.Enabled && !string.IsNullOrWhiteSpace(agent.Schedule)).ToList();
        var reviewZone = scheduled.Any(agent => agent.Id == VaultReviewTime.AgentId && agent.ScheduleTimeZone is null)
            ? (await VaultReviewTime.AgentZoneAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), host, cancellation)).TimeZone
            : null;

        return scheduled.Select(agent => EntryOf(agent, reviewZone)).ToList();
    }

    private CronEntry EntryOf(AgentSummary agent, string? reviewZone)
    {
        var isRare = !CronDue.FiresMoreOftenThan(agent.Schedule!, CatchUpBelow, clock.GetUtcNow());
        var zone = ZoneOf(agent, reviewZone);

        return new CronEntry($"agent:{agent.Id}", agent.Schedule!, new DispatchAgent(agent.Id), zone, isRare ? DateTimeOffset.MinValue : null);
    }

    // A zone PowerLoom can't read would never be due: that agent runs in UTC instead.
    private static string? ZoneOf(AgentSummary agent, string? reviewZone)
    {
        var zone = agent.ScheduleTimeZone ?? (agent.Id == VaultReviewTime.AgentId ? reviewZone : null);

        return zone is not null && CronDue.IsValid(agent.Schedule!, zone) ? zone : null;
    }
}
