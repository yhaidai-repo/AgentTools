using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;
using Wolverine;

namespace PowerLoom.Features.Flows;

// What the syncs use to hand their events to Flow: whether a vault's sync is Flow's (the vault's `syncHandler` setting), and
// the publishing of events not recorded yet, so a sync that sees the same thing on every run (a bug nobody prepared, a
// listed PR) sends it once.
public sealed class SyncTriggerPublisher(PowerLoomDbContext db, IMessageBus bus)
{
    public Task<bool> IsFlowAsync(string vault, string sync, CancellationToken cancellation) => VaultSyncHandlers.IsFlowAsync(db, vault, sync, cancellation);

    // The vaults among `vaults` whose `sync` Flow handles.
    public Task<HashSet<string>> FlowVaultsAsync(IEnumerable<string> vaults, string sync, CancellationToken cancellation) => VaultSyncHandlers.FlowVaultsAsync(db, vaults, sync, cancellation);

    // The count published.
    public async Task<int> PublishUnrecordedAsync(IReadOnlyList<SyncTriggerRaised> events, CancellationToken cancellation)
    {
        var unrecorded = new List<SyncTriggerRaised>();

        foreach (var group in events.GroupBy(raised => (raised.Vault, raised.Trigger)))
            unrecorded.AddRange(await UnrecordedAsync(group.Key.Vault, group.Key.Trigger, group.ToList(), cancellation));

        foreach (var raised in unrecorded)
            await bus.PublishAsync(raised);

        return unrecorded.Count;
    }

    private async Task<IEnumerable<SyncTriggerRaised>> UnrecordedAsync(string vault, string trigger, List<SyncTriggerRaised> events, CancellationToken cancellation)
    {
        var recorded = await FlowTriggerEvents.RecordedAsync(db, vault, trigger, events.Select(raised => raised.SubjectKey).ToList(), cancellation);

        return events.Where(raised => !recorded.Contains(raised.SubjectKey));
    }
}
