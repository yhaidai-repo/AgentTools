using MimeKit;
using PowerLoom.Contracts;
using PowerLoom.Contracts.Imports;
using PowerLoom.Features.Flows;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Notifications;
using PowerLoom.MailIntegration.Features.Sync.Models;
using PowerLoom.MailIntegration.Features.Trusted;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Sync;

// What one new mail starts (plan AD). An attempt is counted first (MailLedger.BeginAttemptAsync), then, in this order, so a retry of a
// half-handled mail repeats nothing:
//   1. the mail is fetched (up to the size cap; a mail over it is set aside, not failed);
//   2. a mail from the admin address that the mailbox's provider verified is stored as a notification the apps show (AdminMailNotifier);
//   3. the New mail events: one per matching flow, de-duplicated by mailbox, message id and flow (the event's subject key), with the mail
//      kept for the flow's task (`mail_message.eml`) before the event goes out; only for a trusted sender the mailbox's provider verified
//      (TrustedAddresses.CheckInboundAsync), else the mail is handled like one no flow matched;
//   4. the link job, only for a mail of the vault's link job (LinkJob: its mailbox and subjects) that may name a work item and comes from a
//      trusted sender (the same check as step 3): ADO work item links in the mail sync those PBIs and raise New PBI (IMailLinkJob). The New
//      mail filters of the flows are separate from it.
// The expected failures (the mailbox refusing the fetch, the link job failing in a way a retry can fix) come back as a problem; ADO not
// being configured is not a failure. Unexpected exceptions are the caller's to record.
public sealed class MailHandling(MailLedger ledger, SyncTriggerPublisher triggers, IMailLinkJob linkJob, TrustedAddresses trusted, AdminMailNotifier adminNotifier, ILogger<MailHandling> logger)
{
    private const string ImportSource = "mail";

    public async Task<Outcome<bool>> HandleAsync(string vault, MailboxConnection mailbox, IMailboxReader reader, MailRef mail, MailRules rules, long maxBytes, CancellationToken cancellation)
    {
        if (mail.SizeBytes > maxBytes)
            return await SkipAsync(vault, mailbox, mail, $"The mail is {mail.SizeBytes / 1024 / 1024} MB, over the {maxBytes / 1024 / 1024} MB cap, so it was not fetched.", cancellation);

        var row = await ledger.BeginAttemptAsync(vault, mailbox.Id, mail, cancellation);

        if (row is null)
            return ParkedAsync(mailbox, mail);

        var fetched = await FetchAsync(reader, mail, maxBytes, cancellation);

        if (fetched.Problem is { Status: 413 })
            return await SkipAsync(vault, mailbox, mail, "The mail grew past the size cap while it was being fetched, so it was set aside.", cancellation);

        if (!fetched.Ok)
            return Outcome<bool>.Failure(fetched.Problem);

        return await HandleFetchedAsync(vault, mailbox, mail, row, fetched.Value, rules, cancellation);
    }

    private async Task<Outcome<bool>> HandleFetchedAsync(string vault, MailboxConnection mailbox, MailRef mail, MailMessage row, byte[] eml, MailRules rules, CancellationToken cancellation)
    {
        var message = MessageOf(eml);
        var parsed = ParsedMail.Of(message, mailbox);

        await ledger.DescribeAsync(row, parsed, cancellation);
        await adminNotifier.NotifyAsync(vault, mailbox, mail, message, parsed, cancellation);

        var senderTrust = new Lazy<Task<bool>>(() => SenderIsTrustedAsync(vault, mailbox, mail, message, cancellation));

        await RaiseEventsAsync(vault, mailbox, mail, parsed, row, eml, rules.Flows, senderTrust, cancellation);

        var linked = await RunLinkJobAsync(vault, mailbox, mail, parsed, rules.LinkJob, senderTrust, cancellation);

        if (linked.Ok)
            await ledger.SettleAsync(row, cancellation);

        return linked;
    }

    private async Task<Outcome<bool>> SkipAsync(string vault, MailboxConnection mailbox, MailRef mail, string reason, CancellationToken cancellation)
    {
        await ledger.SkipAsync(vault, mailbox.Id, mail, reason, cancellation);
        logger.LogWarning("mail {MessageId} in {Mailbox} of {Vault} skipped: {Reason}", mail.MessageId, mailbox.Name, vault, reason);

        return Outcome<bool>.Success(false);
    }

    private Outcome<bool> ParkedAsync(MailboxConnection mailbox, MailRef mail)
    {
        logger.LogWarning("mail {MessageId} in {Mailbox} is parked: it used up its {Attempts} attempts without finishing", mail.MessageId, mailbox.Name, MailStatuses.MaxAttempts);

        return Outcome<bool>.Success(false);
    }

    private static async Task<Outcome<byte[]>> FetchAsync(IMailboxReader reader, MailRef mail, long maxBytes, CancellationToken cancellation)
    {
        try
        {
            return Outcome<byte[]>.Success(await reader.FetchAsync(mail, maxBytes, cancellation));
        }
        catch (MailRequestException error)
        {
            return Outcome<byte[]>.Failure(new Problem(error.Status, error.Message));
        }
    }

    private static MimeMessage MessageOf(byte[] eml)
    {
        using var stream = new MemoryStream(eml);

        return MimeMessage.Load(stream);
    }

    private async Task RaiseEventsAsync(string vault, MailboxConnection mailbox, MailRef mail, ParsedMail parsed, MailMessage row, byte[] eml, IReadOnlyList<MailTriggerFlow> flows, Lazy<Task<bool>> senderTrust, CancellationToken cancellation)
    {
        var matching = MailTriggerFlows.Matching(flows, mailbox.Id, parsed);

        if (matching.Count == 0)
            return;

        if (!await senderTrust.Value)
            return;

        await ledger.KeepCopyAsync(row, eml, cancellation);

        var events = matching.Select(flow => EventOf(vault, mailbox, mail, parsed, flow)).ToList();
        var published = await triggers.PublishUnrecordedAsync(events, cancellation);

        logger.LogInformation("mail {MessageId} in {Mailbox}: {Matched} flow(s) match, {Published} event(s) published", mail.MessageId, mailbox.Name, matching.Count, published.Count);
        logger.LogDebug("mail {MessageId} is about {Subject}", mail.MessageId, parsed.Subject);
    }

    // Every New mail flow and the link job run only for a trusted sender the mailbox's provider verified (user decision 2026-11-28), whatever the filter.
    private async Task<bool> SenderIsTrustedAsync(string vault, MailboxConnection mailbox, MailRef mail, MimeMessage message, CancellationToken cancellation)
    {
        var trust = await trusted.CheckInboundAsync(message, mailbox, cancellation);

        if (!trust.Trusted)
            logger.LogInformation("mail {MessageId} in {Mailbox} of {Vault} starts no flow and no link job: {Reason}", mail.MessageId, mailbox.Name, vault, trust.Reason);

        return trust.Trusted;
    }

    private static SyncTriggerRaised EventOf(string vault, MailboxConnection mailbox, MailRef mail, ParsedMail parsed, MailTriggerFlow flow)
    {
        var info = new SyncTriggerMail(mailbox.Id, mail.MessageId, parsed.Subject, parsed.From, mail.ReceivedAt.UtcDateTime, parsed.Dmarc);

        return new SyncTriggerRaised(vault, FlowTriggers.NewMail, $"{mailbox.Id}:{mail.MessageId}:{flow.FlowId}", new SyncTriggerPayload(parsed.Subject, "", Mail: info, FlowId: flow.FlowId));
    }

    // Success(true): the link job ran. Success(false): it did not apply or ADO is not configured. Failure: a retry can fix it.
    private async Task<Outcome<bool>> RunLinkJobAsync(string vault, MailboxConnection mailbox, MailRef mail, ParsedMail parsed, LinkJob job, Lazy<Task<bool>> senderTrust, CancellationToken cancellation)
    {
        if (!parsed.MayNameWorkItems || !job.Reads(mailbox.Id, parsed.Subject))
            return Outcome<bool>.Success(false);

        if (!await senderTrust.Value)
        {
            logger.LogInformation("mail {MessageId} in {Mailbox}: link job skipped: the sender is not trusted", mail.MessageId, mailbox.Name);

            return Outcome<bool>.Success(false);
        }

        var request = new PbiImportRequest(ImportSource, $"{mailbox.Id}:{mail.MessageId}", parsed.Subject, parsed.From, mail.ReceivedAt.ToString("O"), null, parsed.Html, parsed.Text, null);
        var imported = await linkJob.ImportAsync(vault, request, cancellation);

        if (imported.Ok)
            return Outcome<bool>.Success(true);

        if (imported.Problem.Status >= 500)
            return Outcome<bool>.Failure(imported.Problem);

        logger.LogInformation("mail {MessageId} in {Mailbox}: link job skipped: {Reason}", mail.MessageId, mailbox.Name, imported.Problem.Detail);

        return Outcome<bool>.Success(false);
    }
}
