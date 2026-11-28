using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.Contracts.Imports;
using PowerLoom.Features.ImportSources;
using PowerLoom.Features.ImportSources.Models;
using PowerLoom.MailIntegration.Features.Sync.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Sync;

// The mail sync of a vault (plan AD): every enabled, connected mailbox once, then the bookkeeping. The schedule, the switch and the cap per
// mailbox and run are the vault's import settings, as for the meetings import. One mailbox failing (signed out, unreachable) does not
// stop the others; its error is kept in its state for the page. Each mailbox's state is its own value, saved right after its run. The
// vault-wide steps that follow the link job run once at the end, if any mail ran it.
public sealed class MailSync(MailSettingsStore settings, MailStateStore states, ImportSettingsStore imports, MailTriggerFlows triggerFlows, MailboxSync mailboxSync, MailLedger ledger, IMailLinkJob linkJob, IOptions<MailOptions> options, TimeProvider time, ILogger<MailSync> logger)
{
    public async Task<int> RunAsync(string vault, CancellationToken cancellation)
    {
        var current = await settings.ReadAsync(vault, cancellation);
        var mailboxes = current.Mailboxes.Where(mailbox => mailbox.Enabled && mailbox.IsConnected).ToList();

        if (mailboxes.Count == 0)
        {
            await ClearStatusAsync(vault, cancellation);

            return 0;
        }

        var max = (await imports.ReadAsync(vault, cancellation)).MaxItemsPerRun;
        var rules = new MailRules(await triggerFlows.OfVaultAsync(vault, cancellation), current.LinkJob!);
        var runs = new List<MailboxRun>();

        foreach (var mailbox in mailboxes)
            runs.Add(await RunMailboxAsync(vault, mailbox, max, rules, cancellation));

        await HandOutAsync(vault, runs.Sum(run => run.LinkJobs), cancellation);
        await SaveStatusAsync(vault, mailboxes, cancellation);
        await ledger.ForgetOldAsync(vault, time.GetUtcNow().UtcDateTime.AddDays(-options.Value.RetentionDays), cancellation);

        return runs.Sum(run => run.Handled);
    }

    private async Task<MailboxRun> RunMailboxAsync(string vault, MailboxConnection mailbox, int max, MailRules rules, CancellationToken cancellation)
    {
        var state = await states.ReadAsync(vault, mailbox.Id, cancellation) ?? new MailboxState();
        var started = time.GetUtcNow().UtcDateTime;
        var run = await mailboxSync.RunAsync(vault, mailbox, state, max, rules, cancellation);

        if (!await StillConnectedAsync(vault, mailbox.Id, cancellation))
        {
            await ForgetRemovedAsync(vault, mailbox.Id, cancellation);

            return run;
        }

        if (run.Reset)
            await ledger.ParkPendingAsync(vault, mailbox.Id, "The mailbox started over (changed account, server or folder, or the provider renumbered it), so this mail belongs to the old position.", cancellation);

        state.Cursor = run.Cursor;
        state.Identity = run.Reset ? mailbox.SyncIdentity : state.Identity;
        state.SyncedUntil = run.Error is null ? started : state.SyncedUntil;
        state.LastRunAt = time.GetUtcNow().UtcDateTime;
        state.LastError = run.Error;
        state.LastHandled = run.Handled;
        state.LastFailed = run.Failed;
        await states.SaveAsync(vault, mailbox.Id, state, cancellation);

        return run;
    }

    // A mailbox removed while its run was going must not leave rows or state behind.
    private async Task<bool> StillConnectedAsync(string vault, string mailboxId, CancellationToken cancellation)
    {
        return (await settings.ReadAsync(vault, cancellation)).Mailboxes.Any(mailbox => mailbox.Id == mailboxId);
    }

    private async Task ForgetRemovedAsync(string vault, string mailboxId, CancellationToken cancellation)
    {
        await ledger.ForgetMailboxAsync(vault, mailboxId, cancellation);
        await states.DeleteAsync(vault, mailboxId, cancellation);
    }

    private async Task HandOutAsync(string vault, int linkJobs, CancellationToken cancellation)
    {
        if (linkJobs == 0)
            return;

        try
        {
            await linkJob.HandOutAsync(vault, cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning(error, "mail sync {Vault}: the steps after the link job failed; the ADO sync runs them again", vault);
        }
    }

    // A vault with no connected mailbox has no sources: a status an earlier run (or the old Outlook exporter) left would show them, and a
    // "last read" time, for ever. Written only when there is something to forget, so an idle vault doesn't write on every tick.
    private async Task ClearStatusAsync(string vault, CancellationToken cancellation)
    {
        var saved = await imports.ReadStatusAsync(vault, cancellation);

        if (saved is null || (!saved.Configured && saved.Sources.Count == 0))
            return;

        await imports.SaveStatusAsync(vault, new ImportRunStatus(false, time.GetUtcNow().UtcDateTime.ToString("O"), []), cancellation);
    }

    // The Backlog and Configuration show the last look at each source; the mailboxes are the sources now.
    private async Task SaveStatusAsync(string vault, IReadOnlyList<MailboxConnection> mailboxes, CancellationToken cancellation)
    {
        var failed = await ledger.FailedCountsAsync(vault, mailboxes.Select(mailbox => mailbox.Id).ToList(), cancellation);
        var sources = mailboxes.Select(mailbox => new ImportSourceStatus(mailbox.Name, 0, failed.GetValueOrDefault(mailbox.Id))).ToList();

        await imports.SaveStatusAsync(vault, new ImportRunStatus(true, time.GetUtcNow().UtcDateTime.ToString("O"), sources), cancellation);
    }
}
