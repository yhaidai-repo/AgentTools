using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Flows;

// An event is recorded before its message is published, so a message lost in between (a crash, a restart that dropped it) leaves it
// pending with no run, and a message that died while running its flows leaves the claim (`running`) unfinished. Every minute this
// publishes again the events that have been pending for a few minutes or whose claim is stale; the handler resumes them
// (FlowTriggerEvents.ClaimAsync), and the flows that started stay as they are. The Wolverine outbox is not used: the batch
// and the event are written by hand-opened transactions around SQL, and the sweep also covers a message that was dead-lettered.
public sealed class PendingTriggerCronSource(IServiceScopeFactory scopes) : ICronSource
{
    public const string Cron = "* * * * *";

    private const int PendingMinutes = 3;
    private const int MaxPerTick = 50;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var pendingSince = DateTime.UtcNow.AddMinutes(-PendingMinutes);
        var claimedSince = DateTime.UtcNow.AddMinutes(-FlowTriggerEvents.ClaimStaleMinutes);
        var pending = await db.FlowTriggerEvents.AsNoTracking()
            .Where(row => (row.Outcome == FlowTriggerOutcomes.Pending && row.RaisedAt < pendingSince) || (row.Outcome == FlowTriggerOutcomes.Running && row.ClaimedAt < claimedSince))
            .OrderBy(row => row.Id).Take(MaxPerTick).ToListAsync(cancellation);

        return pending.Select(row => new CronEntry($"trigger-event:{row.Id}", Cron, new SyncTriggerRaised(row.Vault, row.Trigger, row.SubjectKey, JsonSerializer.Deserialize<SyncTriggerPayload>(row.Payload, Json)!))).ToList();
    }
}
