using Microsoft.Extensions.Options;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Sync.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;

namespace PowerLoom.MailIntegration.Features.Sync;

// One run over one mailbox (plan AD), on the provider's own cursor (Gmail history id, Graph delta link, IMAP UIDVALIDITY and last UID):
//   - First run, a changed identity (kind, account, server, folder) or a cursor the provider lost: the run takes the mailbox's position now,
//     so the mail already there counts as seen and nothing fires for it.
//   - Later runs: the mails that failed before are tried again, then the mails new since the cursor are read, so that the retries and the
//     new mails together come to about `max`, and each is handled once; the ledger skips any it has settled. The cursor moves to where the
//     provider says the batch ended.
// Each mail has its own timeout and counts its attempt before it is fetched, so a mail that hangs is parked after a few runs; the whole run
// has a deadline too, so a slow or hostile server can't hold the queue.
public sealed class MailboxSync(IMailboxReaders readers, MailLedger ledger, MailHandling handling, IOptions<MailOptions> options, ILogger<MailboxSync> logger)
{
    public async Task<MailboxRun> RunAsync(string vault, MailboxConnection mailbox, MailboxState state, int max, IReadOnlyList<MailTriggerFlow> flows, CancellationToken cancellation)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
        var tally = new MailRunTally();

        deadline.CancelAfter(options.Value.RunDeadline);

        try
        {
            await using var reader = readers.For(vault, mailbox);

            return state.Cursor is null || state.Identity != mailbox.SyncIdentity
                ? await StartAsync(vault, mailbox, reader, deadline.Token)
                : await ReadNewAsync(vault, mailbox, reader, state, max, flows, tally, deadline.Token);
        }
        catch (OperationCanceledException) when (!cancellation.IsCancellationRequested)
        {
            return new MailboxRun(tally.Handled, tally.Failed, state.Cursor, $"The run took longer than {options.Value.RunDeadlineSeconds} seconds and was cancelled.", LinkJobs: tally.LinkJobs);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning(error, "mail sync of {Mailbox} in {Vault} stopped", mailbox.Name, vault);

            return new MailboxRun(tally.Handled, tally.Failed, state.Cursor, error.Message, LinkJobs: tally.LinkJobs);
        }
    }

    private async Task<MailboxRun> StartAsync(string vault, MailboxConnection mailbox, IMailboxReader reader, CancellationToken cancellation)
    {
        var cursor = await reader.StartAsync(cancellation);

        logger.LogInformation("mail sync of {Mailbox} in {Vault}: taking the mailbox's position now; mail already there counts as seen", mailbox.Name, vault);

        return new MailboxRun(0, 0, cursor, null, Reset: true);
    }

    private async Task<MailboxRun> ReadNewAsync(string vault, MailboxConnection mailbox, IMailboxReader reader, MailboxState state, int max, IReadOnlyList<MailTriggerFlow> flows, MailRunTally tally, CancellationToken cancellation)
    {
        var retries = await ledger.PendingAsync(vault, mailbox.Id, max, cancellation);
        var batch = await ReadBatchAsync(reader, state, Math.Max(0, max - retries.Count), cancellation);

        if (batch.CursorLost)
            return await StartAsync(vault, mailbox, reader, cancellation);

        var settled = await ledger.SettledAsync(vault, mailbox.Id, batch.Mails.Select(mail => mail.MessageId).ToList(), cancellation);
        var fresh = retries.Concat(batch.Mails.Where(mail => !settled.Contains(mail.MessageId) && retries.All(retry => retry.MessageId != mail.MessageId))).ToList();

        foreach (var mail in fresh)
            tally.Add(await TryHandleAsync(vault, mailbox, reader, mail, flows, cancellation));

        return new MailboxRun(tally.Handled, tally.Failed, batch.Cursor, null, LinkJobs: tally.LinkJobs);
    }

    // With no room left (the retries filled the run) the cursor stays where it is and the rest waits for the next run.
    private static Task<MailBatch> ReadBatchAsync(IMailboxReader reader, MailboxState state, int room, CancellationToken cancellation)
    {
        var lastRun = new DateTimeOffset(DateTime.SpecifyKind(state.SyncedUntil ?? DateTime.UtcNow, DateTimeKind.Utc));

        return room == 0 ? Task.FromResult(new MailBatch([], state.Cursor!, true)) : reader.ReadAsync(state.Cursor!, lastRun, room, cancellation);
    }

    private async Task<MailHandleResult> TryHandleAsync(string vault, MailboxConnection mailbox, IMailboxReader reader, MailRef mail, IReadOnlyList<MailTriggerFlow> flows, CancellationToken cancellation)
    {
        try
        {
            using var each = CancellationTokenSource.CreateLinkedTokenSource(cancellation);

            each.CancelAfter(options.Value.MailTimeout);

            var handled = await handling.HandleAsync(vault, mailbox, reader, mail, flows, options.Value.MaxMessageBytes, each.Token);

            return handled.Ok ? new MailHandleResult(true, handled.Value) : await FailedAsync(vault, mailbox, mail, handled.Problem.Detail, cancellation);
        }
        catch (OperationCanceledException) when (!cancellation.IsCancellationRequested)
        {
            return await FailedAsync(vault, mailbox, mail, $"The mail took longer than {options.Value.MailTimeoutSeconds} seconds and was cancelled.", cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning(error, "mail {MessageId} in {Mailbox} of {Vault} failed", mail.MessageId, mailbox.Name, vault);

            return await FailedAsync(vault, mailbox, mail, error.Message, cancellation);
        }
    }

    private async Task<MailHandleResult> FailedAsync(string vault, MailboxConnection mailbox, MailRef mail, string error, CancellationToken cancellation)
    {
        var parked = await ledger.FailAsync(vault, mailbox.Id, mail, error, cancellation);

        if (parked)
            logger.LogWarning("mail {MessageId} in {Mailbox} of {Vault} is parked after {Attempts} failed attempts: {Error}", mail.MessageId, mailbox.Name, vault, MailStatuses.MaxAttempts, error);

        return new MailHandleResult(false, false);
    }
}
