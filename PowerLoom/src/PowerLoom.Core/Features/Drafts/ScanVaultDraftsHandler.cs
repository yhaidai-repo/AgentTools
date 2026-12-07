using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows;
using PowerLoom.Infrastructure.VaultCapture;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Drafts;

// The scan lists the vault's drafts (PowerLoom's first, then oldest first); a task whose draft is gone is done, and a capture whose
// draft is gone is merged. It creates no tech-writer task (user decision 2026-11-11: syncs and scans make no agent task); the
// drafts it has not seen raise `vault.newDraft` (NewDraftTriggers), and the flows listening make the tasks. The "Docs from drafts"
// system flow is made first when the vault has none yet, so it exists before an event is handled. Drafts that stayed after their merge
// task ended are retried or flagged (LeftoverDrafts).
public static class ScanVaultDraftsHandler
{
    private const string PowerLoomSource = "session finding: powerloom";

    public static async Task Handle(ScanVaultDrafts message, PowerLoomDbContext db, IVaultCapture capture, DocsFromDraftsFlow docsFlow, NewDraftTriggers newDrafts, LeftoverDrafts leftovers, ILogger<ScanVaultDrafts> logger, CancellationToken cancellation)
    {
        await docsFlow.TryEnsureAsync(message.Vault, cancellation);

        var drafts = await capture.ListDraftsAsync(message.Vault, PowerLoomSource, cancellation);

        var waiting = await DraftTasks.WaitingAsync(db, message.Vault, cancellation);
        await DraftTasks.FollowRenamedAsync(db, waiting, drafts.DistinctBy(NewDraftTriggers.KeyOf).ToDictionary(NewDraftTriggers.KeyOf, draft => (draft.Name, draft.Path)), cancellation);

        var written = await VaultCaptures.WrittenNamesAsync(db, message.Vault, cancellation);
        var stillDrafts = await capture.IsDraftAsync(message.Vault, waiting.Select(DraftTasks.DraftNameOf).Concat(written).Distinct().ToList(), cancellation);
        var closed = await DraftTasks.CloseGoneAsync(db, waiting, stillDrafts, cancellation);
        var merged = await VaultCaptures.MarkMergedAsync(db, message.Vault, stillDrafts, cancellation);

        var raised = await newDrafts.RunAsync(message.Vault, drafts, cancellation);

        var leftover = await leftovers.RunAsync(message.Vault, drafts, cancellation);

        logger.LogInformation("drafts {Vault}: {Drafts} draft(s), {Raised} new, {Retried} retried, {Flagged} stuck, {Closed} task(s) closed (draft gone), {Merged} capture(s) merged", message.Vault, drafts.Count, raised.Count, leftover.Retried, leftover.Flagged, closed, merged);
    }
}
