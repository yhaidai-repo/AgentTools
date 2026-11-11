using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;

namespace PowerLoom.Features.Pbis.BugBatches;

// A sync's new bugs are grouped by parent PBI, each bug once (Bugs.ToPrepareAsync: per appearance), and each group is published as
// one `ado.newBug` event listing every bug (target the parent, the bugs in the start nodes' task body), after an ADO sync and when a
// bug is reported in PowerLoom (user decisions 2026-11-09 and 2026-11-11). No Management task is made: the event only starts the
// flows that listen to it. Nothing waits for an earlier group: a bug that comes later goes in a later group.
public sealed class BugBatchStarter(PowerLoomDbContext db, IMessageBus bus, ILogger<BugBatchStarter> logger)
{
    private const int KeyHashLength = 16;
    private const string Actor = "sync";

    // The groups handed over, for all parents or one.
    public async Task<int> StartAsync(int? parentId, CancellationToken cancellation)
    {
        var parents = (await Bugs.ToPrepareAsync(db, parentId, cancellation)).Select(bug => bug.ParentId).Distinct().ToList();
        var started = 0;

        foreach (var parent in parents)
            started += await RaiseParentAsync(parent, cancellation);

        return started;
    }

    // One parent at a time, under a lock of the parent: the eligible bugs are read again inside the transaction, so a report and a
    // sync (or two reports) racing for the same parent hand every bug over once, in one of their events. The event is recorded
    // (pending) and the bugs are marked handed over in that one transaction, then the message runs the flows: a bug never counts as
    // handed over without an event that carries it, and a pending event whose message was lost is published again by
    // PendingTriggerCronSource. Each bug gets its note, and no task or stage: nothing holds it but the flows.
    private async Task<int> RaiseParentAsync(int parentId, CancellationToken cancellation)
    {
        SyncTriggerRaised raised;
        List<BugToPrepare> bugs;

        await using (var transaction = await db.Database.BeginTransactionAsync(cancellation))
        {
            await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({LockKeyOf(parentId)}, 0))", cancellation);

            bugs = await Bugs.ToPrepareAsync(db, parentId, cancellation);

            if (bugs.Count == 0)
                return 0;

            raised = EventOf(bugs[0].Vault, parentId, bugs);

            await FlowTriggerEvents.RecordAsync(db, raised, FlowTriggerOutcomes.Pending, cancellation);

            if (await Bugs.MarkHandedOverAsync(db, bugs, raised.SubjectKey, cancellation) != bugs.Count)
                return 0;

            await transaction.CommitAsync(cancellation);
        }

        await PublishAsync(raised, bugs, cancellation);

        return 1;
    }

    private async Task PublishAsync(SyncTriggerRaised raised, List<BugToPrepare> bugs, CancellationToken cancellation)
    {
        await bus.PublishAsync(raised);

        foreach (var bug in bugs)
            await bus.PublishAsync(new PreparePbi(raised.Vault, bug.AdoId, Actor, Mode: PrepareMode.NoteOnly));

        logger.LogInformation("sync: {Count} bug(s) of PBI-{Parent} handed over: {Ids}", bugs.Count, raised.Payload.PbiId, string.Join(", ", bugs.Select(bug => bug.AdoId)));
    }

    private static SyncTriggerRaised EventOf(string vault, int parentId, List<BugToPrepare> bugs)
    {
        var payload = new SyncTriggerPayload($"{bugs.Count} new bug(s) of PBI-{parentId}", "", PbiId: parentId, Bugs: bugs.Select(bug => new SyncTriggerBug(bug.AdoId, bug.Title, bug.Description)).ToList());

        return new SyncTriggerRaised(vault, FlowTriggers.NewBug, $"{parentId}:{BatchHash(bugs)}", payload);
    }

    private static string LockKeyOf(int parentId) => $"bug-batch:{parentId}";

    // A fixed-length key for the sorted bugs, each at its appearance: a reopened bug is a new batch.
    private static string BatchHash(List<BugToPrepare> bugs)
    {
        var list = string.Join(",", bugs.OrderBy(bug => bug.AdoId).Select(bug => $"{bug.AdoId}:{bug.Appearance}"));

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(list)))[..KeyHashLength];
    }
}
