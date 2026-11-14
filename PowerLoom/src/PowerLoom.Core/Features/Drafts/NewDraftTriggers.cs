using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows;
using PowerLoom.Infrastructure.VaultCapture.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Drafts;

// `vault.newDraft` (plan AI, user decision 2026-11-14): one event per draft the scan has not seen. The key is the draft's name and its
// capture id (`captured` when it has none), so a draft merged and captured again under the same name fires again, even on the same
// day, and one that waits fires once, appended to or not. Like the other triggers it is always published: a flow that listens runs
// (FlowTriggerRuns, one execution per flow, each on a docs task for the draft) and otherwise the event is only recorded. The first scan of a vault seeds the drafts already there as seen, so nothing fires for them.
// A draft that already has an unfinished docs task (a hand-off made it) is counted as seen too. The scan itself makes no task.
public sealed class NewDraftTriggers(PowerLoomDbContext db, SyncTriggerPublisher triggers)
{
    public const string SeededSetting = "newDraftTriggerSeeded";

    public const int MaxPerRun = 20;

    // The keys of the events published, in the scan's order (PowerLoom's own drafts first, then oldest first).
    public async Task<IReadOnlyList<string>> RunAsync(string vault, IReadOnlyList<VaultDraft> drafts, CancellationToken cancellation)
    {
        if (await SeedFirstAsync(vault, drafts, cancellation))
            return [];

        var unseen = await UnseenAsync(vault, drafts, cancellation);
        var taken = await DraftTasks.NamesWithUnfinishedTaskAsync(db, vault, unseen.Select(draft => draft.Name).ToList(), cancellation);

        await FlowTriggerEvents.RecordManyAsync(db, unseen.Where(draft => taken.Contains(draft.Name)).Select(draft => EventOf(vault, draft)).ToList(), FlowTriggerOutcomes.Seeded, cancellation);

        var raised = unseen.Where(draft => !taken.Contains(draft.Name)).Take(MaxPerRun).Select(draft => EventOf(vault, draft)).ToList();

        await triggers.PublishAsync(raised);

        return raised.Select(published => published.SubjectKey).ToList();
    }

    // The drafts (one event key once) with no event recorded for their key: one query for all of them.
    private async Task<List<VaultDraft>> UnseenAsync(string vault, IReadOnlyList<VaultDraft> drafts, CancellationToken cancellation)
    {
        var recorded = await FlowTriggerEvents.RecordedAsync(db, vault, FlowTriggers.NewDraft, drafts.Select(KeyOf).ToList(), cancellation);

        return drafts.Where(draft => !recorded.Contains(KeyOf(draft))).DistinctBy(KeyOf).ToList();
    }

    // True when this call seeded.
    private async Task<bool> SeedFirstAsync(string vault, IReadOnlyList<VaultDraft> drafts, CancellationToken cancellation)
    {
        if (await VaultSettings.ReadRawAsync(db, vault, SeededSetting, cancellation) is not null)
            return false;

        await FlowTriggerEvents.RecordManyAsync(db, drafts.Select(draft => EventOf(vault, draft)).ToList(), FlowTriggerOutcomes.Seeded, cancellation);
        await VaultSettings.SaveIfAbsentAsync(db, vault, SeededSetting, true, cancellation);

        return true;
    }

    // The draft's name and the capture id VaultCapture wrote into it when it created the draft (an append keeps it, a draft captured again after a
    // merge gets a new one, even on the same day); a draft without one (old or written by hand) is keyed by its `captured` date.
    private static string KeyOf(VaultDraft draft) => $"{draft.Name}:{(string.IsNullOrWhiteSpace(draft.CaptureId) ? draft.Captured : draft.CaptureId)}";

    private static SyncTriggerRaised EventOf(string vault, VaultDraft draft)
    {
        var named = new SyncTriggerDraft(draft.Name, draft.Title, draft.Project, draft.Captured, draft.Source, draft.Target, draft.Path);

        return new SyncTriggerRaised(vault, FlowTriggers.NewDraft, KeyOf(draft), new SyncTriggerPayload(draft.Title, "", Draft: named));
    }
}
