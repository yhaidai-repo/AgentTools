using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Persistence;
using Wolverine;

namespace PowerLoom.Features.Flows;

// What the syncs use to hand their events to Flow: the publishing of events not recorded yet, so a sync that sees the same
// thing on every run (a listed PR, a bug) sends it once. Events are always published (user decision 2026-11-11): no flow
// listening only records them.
public sealed class SyncTriggerPublisher(PowerLoomDbContext db, IMessageBus bus)
{
    // The events published: those not recorded before.
    public async Task<List<SyncTriggerRaised>> PublishUnrecordedAsync(IReadOnlyList<SyncTriggerRaised> events, CancellationToken cancellation)
    {
        var unrecorded = new List<SyncTriggerRaised>();

        foreach (var group in events.GroupBy(raised => (raised.Vault, raised.Trigger)))
            unrecorded.AddRange(await UnrecordedAsync(group.Key.Vault, group.Key.Trigger, group.ToList(), cancellation));

        await PublishAsync(unrecorded);

        return unrecorded;
    }

    // For a caller that has left out the events recorded before itself.
    public async Task PublishAsync(IEnumerable<SyncTriggerRaised> events)
    {
        foreach (var raised in events)
            await bus.PublishAsync(raised);
    }

    private async Task<IEnumerable<SyncTriggerRaised>> UnrecordedAsync(string vault, string trigger, List<SyncTriggerRaised> events, CancellationToken cancellation)
    {
        var recorded = await FlowTriggerEvents.RecordedAsync(db, vault, trigger, events.Select(raised => raised.SubjectKey).ToList(), cancellation);

        return events.Where(raised => !recorded.Contains(raised.SubjectKey));
    }
}
