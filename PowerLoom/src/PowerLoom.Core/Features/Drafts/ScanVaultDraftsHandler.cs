using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Infrastructure.VaultCapture;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Drafts;

// The scan lists the vault's drafts (PowerLoom's first, then oldest first); a task whose draft is gone is done, and a capture whose
// draft is gone is merged. It creates no tech-writer task (user decision 2026-11-11: syncs and scans make no agent task); the
// listing is what a `vault.newDraft` trigger will use.
public static class ScanVaultDraftsHandler
{
    private const string PowerLoomSource = "session finding: powerloom";

    public static async Task Handle(ScanVaultDrafts message, PowerLoomDbContext db, IVaultCapture capture, ILogger<ScanVaultDrafts> logger, CancellationToken cancellation)
    {
        var drafts = await capture.ListDraftsAsync(message.Vault, PowerLoomSource, cancellation);

        var waiting = await DraftTasks.WaitingAsync(db, message.Vault, cancellation);
        var written = await VaultCaptures.WrittenNamesAsync(db, message.Vault, cancellation);
        var stillDrafts = await capture.IsDraftAsync(message.Vault, waiting.Select(DraftTasks.DraftNameOf).Concat(written).Distinct().ToList(), cancellation);
        var closed = await DraftTasks.CloseGoneAsync(db, waiting, stillDrafts, cancellation);
        var merged = await VaultCaptures.MarkMergedAsync(db, message.Vault, stillDrafts, cancellation);

        logger.LogInformation("drafts {Vault}: {Drafts} draft(s), {Closed} task(s) closed (draft gone), {Merged} capture(s) merged", message.Vault, drafts.Count, closed, merged);
    }
}
