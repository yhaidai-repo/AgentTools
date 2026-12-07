using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Drafts.Models;
using PowerLoom.Features.Flows;
using PowerLoom.Infrastructure.VaultCapture.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Drafts;

// A draft that stays after its merge task ended (user decision 2026-12-07: retried once, then flagged). RetryAfter days after a task
// that is done or gave up, one more `vault.newDraft` event is raised for it, once per draft key (the event's own record counts the
// retry, so a rename changes nothing). When that retry ended too and the draft is still there, no more are raised: its last task is
// marked for the vault review. Only new leftovers are retried (user decision 2026-12-07): one whose last task ended before the first
// run in its vault is marked at once, so turning the feature on starts no run for old drafts.
public sealed class LeftoverDrafts(PowerLoomDbContext db, SyncTriggerPublisher triggers)
{
    public static readonly TimeSpan RetryAfter = TimeSpan.FromDays(2);

    public const string StartSetting = "leftoverDraftsStart";

    private const string Actor = "drafts";
    private const string ReplacedResolution = "It gave up and the draft stayed: PowerLoom started one more merge task for it.";

    // A retry whose flows have not run yet may still make its task.
    private static readonly string[] UnsettledOutcomes = [FlowTriggerOutcomes.Pending, FlowTriggerOutcomes.Running, FlowTriggerOutcomes.Waiting];

    public async Task<LeftoverDraftCounts> RunAsync(string vault, IReadOnlyList<VaultDraft> drafts, CancellationToken cancellation)
    {
        var start = await StartOfAsync(vault, cancellation);
        var leftovers = await EndedAsync(vault, drafts, cancellation);
        var retries = await RetryOutcomesAsync(vault, leftovers, cancellation);
        var stuck = leftovers.Where(leftover => HasUsedItsRetry(leftover, retries)).ToList();
        var unretried = leftovers.Where(leftover => !retries.ContainsKey(ItemKeys.DraftRetryKey(leftover.Key)) && !IsFlagged(leftover)).ToList();
        var old = unretried.Where(leftover => EndedAt(leftover) < start).ToList();
        var due = unretried.Except(old).Where(IsDueForRetry).ToList();

        var flagged = await FlagAsync(stuck, wasRetried: true, cancellation) + await FlagAsync(old, wasRetried: false, cancellation);
        var retried = await RetryAsync(vault, due, cancellation);

        return new LeftoverDraftCounts(retried, flagged);
    }

    // Written by the first run in the vault and never moved afterwards.
    private async Task<DateTime> StartOfAsync(string vault, CancellationToken cancellation)
    {
        await VaultSettings.SaveIfAbsentAsync(db, vault, StartSetting, new LeftoverDraftsStart(DateTime.UtcNow), cancellation);

        var start = await VaultSettings.ReadAsync<LeftoverDraftsStart>(db, vault, StartSetting, cancellation);

        return start!.At;
    }

    private static DateTime EndedAt(LeftoverDraft leftover) => leftover.Tasks[^1].ClosedAt ?? leftover.Tasks[^1].UpdatedAt;

    private static bool IsFlagged(LeftoverDraft leftover) => ItemData.Has(leftover.Tasks[^1].Data, DraftTasks.StuckKey);

    private async Task<List<LeftoverDraft>> EndedAsync(string vault, IReadOnlyList<VaultDraft> drafts, CancellationToken cancellation)
    {
        var tasks = await DraftTasks.OfDraftsAsync(db, vault, drafts.Select(NewDraftTriggers.KeyOf).ToList(), drafts.Select(draft => draft.Name).ToList(), cancellation);

        return drafts.DistinctBy(NewDraftTriggers.KeyOf)
            .Select(draft => LeftoverOf(draft, tasks))
            .Where(leftover => leftover.Tasks.Count > 0 && !leftover.Tasks.Any(DraftTasks.IsUnfinished))
            .ToList();
    }

    private static LeftoverDraft LeftoverOf(VaultDraft draft, IReadOnlyList<LocalItem> tasks)
    {
        var key = NewDraftTriggers.KeyOf(draft);

        return new LeftoverDraft(draft, key, tasks.Where(task => DraftTasks.IsTaskOf(task, key, draft.Name, draft.Captured)).ToList());
    }

    private async Task<Dictionary<string, string>> RetryOutcomesAsync(string vault, IReadOnlyList<LeftoverDraft> leftovers, CancellationToken cancellation)
    {
        var keys = leftovers.Select(leftover => ItemKeys.DraftRetryKey(leftover.Key)).ToList();

        return await db.FlowTriggerEvents.AsNoTracking()
            .Where(raised => raised.Vault == vault && raised.Trigger == FlowTriggers.NewDraft && keys.Contains(raised.SubjectKey))
            .ToDictionaryAsync(raised => raised.SubjectKey, raised => raised.Outcome, cancellation);
    }

    private static bool HasUsedItsRetry(LeftoverDraft leftover, IReadOnlyDictionary<string, string> retries) =>
        retries.TryGetValue(ItemKeys.DraftRetryKey(leftover.Key), out var outcome) && !UnsettledOutcomes.Contains(outcome);

    // A cancelled or deleted task was stopped by a person, so it is not retried.
    private static bool IsDueForRetry(LeftoverDraft leftover)
    {
        var last = leftover.Tasks[^1];
        var endedByItself = last.Status == ItemStatus.Done || TaskEnding.HasGivenUp(last);

        return endedByItself && EndedAt(leftover) <= DateTime.UtcNow - RetryAfter;
    }

    private async Task<int> FlagAsync(IReadOnlyList<LeftoverDraft> stuck, bool wasRetried, CancellationToken cancellation)
    {
        var unflagged = stuck.Where(leftover => !IsFlagged(leftover)).ToList();

        foreach (var leftover in unflagged)
            Flag(leftover, wasRetried);

        await db.SaveChangesAsync(cancellation);

        return unflagged.Count;
    }

    private static void Flag(LeftoverDraft leftover, bool wasRetried)
    {
        var last = leftover.Tasks[^1];
        var marked = ItemDataEdits.With(last.Data, DraftTasks.StuckKey, leftover.Tasks.Select(task => task.Id).ToList());

        last.Data = wasRetried ? marked : ItemDataEdits.With(marked, DraftTasks.NotRetriedKey, true);
    }

    // Only where a flow listens: without one the retry would make no task, and would use up the draft's one retry.
    private async Task<int> RetryAsync(string vault, IReadOnlyList<LeftoverDraft> due, CancellationToken cancellation)
    {
        if (due.Count == 0 || !await db.Flows.AnyAsync(flow => flow.Vault == vault && flow.Trigger == FlowTriggers.NewDraft, cancellation))
            return 0;

        var retried = due.Take(NewDraftTriggers.MaxPerRun).ToList();

        foreach (var leftover in retried)
            await CancelGivenUpAsync(leftover, cancellation);

        await triggers.PublishAsync(retried.Select(leftover => NewDraftTriggers.EventOf(vault, leftover.Draft, ItemKeys.DraftRetryKey(leftover.Key))));

        return retried.Count;
    }

    // One docs task per draft at a time: a task that gave up is cancelled, so it can't be continued beside the retry.
    private async Task CancelGivenUpAsync(LeftoverDraft leftover, CancellationToken cancellation)
    {
        foreach (var task in leftover.Tasks.Where(TaskEnding.HasGivenUp).ToList())
        {
            task.Resolution = ReplacedResolution;
            await db.SaveChangesAsync(cancellation);
            await ItemStatusChange.CancelIfWaitingAsync(db, task, Actor, cancellation);
        }
    }
}
