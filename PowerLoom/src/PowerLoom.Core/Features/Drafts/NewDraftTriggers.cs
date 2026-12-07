using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows;
using PowerLoom.Infrastructure.VaultCapture.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Drafts;

// `vault.newDraft` (plan AI, user decision 2026-11-14): one event per draft the scan has not seen. The key is the draft's capture id
// (its name and `captured` date when it has none, ItemKeys.VaultDraftKey), so a draft merged and captured again under the same name fires
// again, even on the same day, and one that waits fires once, appended to, renamed or not. Like the other triggers it is always published: a flow that listens runs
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

    // The drafts (one event key once) with no event recorded for them: one query for all of them.
    private async Task<List<VaultDraft>> UnseenAsync(string vault, IReadOnlyList<VaultDraft> drafts, CancellationToken cancellation)
    {
        var recorded = await RecordedKeysAsync(vault, drafts, cancellation);

        return drafts.Where(draft => !IsRecorded(draft, recorded)).DistinctBy(KeyOf).ToList();
    }

    // Events recorded before the capture id became the key were keyed `name:captureId`: they are found by their ending.
    private Task<List<string>> RecordedKeysAsync(string vault, IReadOnlyList<VaultDraft> drafts, CancellationToken cancellation)
    {
        var keys = drafts.Select(KeyOf).ToArray();
        var captureIds = drafts.Select(draft => draft.CaptureId).Where(id => !string.IsNullOrWhiteSpace(id)).ToArray();

        return db.Database.SqlQuery<string>($"""
            select subject_key as "Value" from flow_trigger_event
            where vault = {vault} and "trigger" = {FlowTriggers.NewDraft} and (subject_key = any({keys}) or regexp_replace(subject_key, '^.*:', '') = any({captureIds}))
            """).ToListAsync(cancellation);
    }

    private static bool IsRecorded(VaultDraft draft, IReadOnlyList<string> recorded)
    {
        if (recorded.Contains(KeyOf(draft)))
            return true;

        return !string.IsNullOrWhiteSpace(draft.CaptureId) && recorded.Any(key => key.EndsWith($":{draft.CaptureId}", StringComparison.Ordinal));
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

    // VaultCapture writes a new capture id into a draft it creates; an append keeps it, a draft captured again after a merge gets a new one.
    public static string KeyOf(VaultDraft draft) => ItemKeys.VaultDraftKey(draft.CaptureId, draft.Name, draft.Captured);

    public static SyncTriggerRaised EventOf(string vault, VaultDraft draft) => EventOf(vault, draft, KeyOf(draft));

    public static SyncTriggerRaised EventOf(string vault, VaultDraft draft, string subjectKey)
    {
        var named = new SyncTriggerDraft(draft.Name, draft.Title, draft.Project, draft.Captured, draft.Source, draft.Target, draft.Path, KeyOf(draft));

        return new SyncTriggerRaised(vault, FlowTriggers.NewDraft, subjectKey, new SyncTriggerPayload(draft.Title, "", Draft: named));
    }
}
