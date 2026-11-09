using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Features.Flows;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Settings;
using Wolverine;

namespace PowerLoom.Features.Pbis.BugBatches;

// A sync's new bugs are grouped by parent PBI, each bug once (Bugs.ToPrepareAsync: per appearance), and each group is handed over
// as one item (user decision 2026-11-09), in both modes, after an ADO sync and when a bug is reported in PowerLoom. A vault whose ADO
// sync Flow handles gets one `ado.newBug` event per parent listing every bug (target the parent, the bugs in the start nodes' task
// body); Management gets one new refinement task on the parent covering the group (QueueBugBatchHandler). Nothing waits for an
// earlier group: a bug that comes later goes in a later group.
public sealed class BugBatchStarter(PowerLoomDbContext db, SyncTriggerPublisher triggers, IMessageBus bus, ILogger<BugBatchStarter> logger)
{
    private const int KeyHashLength = 16;
    private const string Actor = "sync";

    // The groups handed over, for all parents or one.
    public async Task<int> StartAsync(int? parentId, CancellationToken cancellation)
    {
        var bugs = await Bugs.ToPrepareAsync(db, parentId, cancellation);
        var flowVaults = await triggers.FlowVaultsAsync(bugs.Select(bug => bug.Vault), SyncHandlerKinds.Ado, cancellation);
        var groups = bugs.GroupBy(bug => (bug.Vault, bug.ParentId)).ToList();

        foreach (var group in groups)
            await StartBatchAsync(group.Key.Vault, group.Key.ParentId, group.ToList(), flowVaults.Contains(group.Key.Vault), cancellation);

        return groups.Count;
    }

    private async Task StartBatchAsync(string vault, int parentId, List<BugToPrepare> bugs, bool flow, CancellationToken cancellation)
    {
        if (flow)
            await RaiseAsync(vault, parentId, bugs, cancellation);
        else
            await bus.PublishAsync(new QueueBugBatch(vault, parentId, bugs.Select(bug => bug.AdoId).ToList()));

        logger.LogInformation("sync: {Count} bug(s) of PBI-{Parent} handed over: {Ids}", bugs.Count, parentId, string.Join(", ", bugs.Select(bug => bug.AdoId)));
    }

    // The event is recorded (pending) and the bugs are marked handed over in one transaction, then the message runs the flows: a
    // bug never counts as handed over without an event that carries it, and a pending event whose message was lost is published
    // again by PendingTriggerCronSource. Each bug gets its note, and no task or stage: nothing holds it but the flows.
    private async Task RaiseAsync(string vault, int parentId, List<BugToPrepare> bugs, CancellationToken cancellation)
    {
        var payload = new SyncTriggerPayload($"{bugs.Count} new bug(s) of PBI-{parentId}", "", PbiId: parentId, Bugs: bugs.Select(bug => new SyncTriggerBug(bug.AdoId, bug.Title, bug.Description)).ToList());
        var raised = new SyncTriggerRaised(vault, FlowTriggers.NewBug, $"{parentId}:{BatchHash(bugs)}", payload);

        await using (var transaction = await db.Database.BeginTransactionAsync(cancellation))
        {
            await FlowTriggerEvents.RecordAsync(db, raised, FlowTriggerOutcomes.Pending, cancellation);
            await Bugs.MarkHandedOverAsync(db, bugs, raised.SubjectKey, cancellation);
            await transaction.CommitAsync(cancellation);
        }

        await bus.PublishAsync(raised);

        foreach (var bug in bugs)
            await bus.PublishAsync(new PreparePbi(vault, bug.AdoId, Actor, Mode: PrepareMode.NoteOnly));
    }

    // A fixed-length key for the sorted bugs, each at its appearance: a reopened bug is a new batch.
    private static string BatchHash(List<BugToPrepare> bugs)
    {
        var list = string.Join(",", bugs.OrderBy(bug => bug.AdoId).Select(bug => $"{bug.AdoId}:{bug.Appearance}"));

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(list)))[..KeyHashLength];
    }
}
