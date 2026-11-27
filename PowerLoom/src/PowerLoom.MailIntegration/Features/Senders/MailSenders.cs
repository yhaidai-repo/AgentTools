using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Senders.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.MailIntegration.Features.Senders;

// The mailbox PowerLoom's own mail (problem reports) goes from: the only mailbox that can send (MailboxConnection.CanSend), or the one
// the user chose once several can. A chosen mailbox that was removed or can no longer send doesn't count.
public sealed class MailSenders(MailSettingsStore settings, PowerLoomDbContext db)
{
    private const string NoSender = "No mailbox can send mail: give an IMAP mailbox an SMTP server in a vault's Settings → Mail.";
    private const string SeveralSenders = "Several mailboxes can send mail: choose the default one in Settings → Mail.";

    public async Task<MailSendersSummary> SummaryAsync(CancellationToken cancellation)
    {
        var senders = await SendersAsync(cancellation);
        var chosen = await GlobalSettings.ReadAsync<MailDefaultSetting>(db, MailDefaultSetting.Key, cancellation);
        var defaultSender = DefaultOf(senders, chosen);

        return new MailSendersSummary(defaultSender, defaultSender is null && senders.Count > 1, senders);
    }

    public async Task<Outcome<MailboxConnection>> DefaultMailboxAsync(CancellationToken cancellation)
    {
        var summary = await SummaryAsync(cancellation);

        if (summary.Default is null)
            return Outcome<MailboxConnection>.Failure(Problem.Conflict(summary.NeedsChoice ? SeveralSenders : NoSender));

        var mailbox = (await settings.ReadAsync(summary.Default.Vault, cancellation)).Mailboxes.Single(entry => entry.Id == summary.Default.MailboxId);

        return Outcome<MailboxConnection>.Success(mailbox);
    }

    public async Task<Outcome<MailSendersSummary>> ChooseAsync(SetMailDefaultRequest request, CancellationToken cancellation)
    {
        var senders = await SendersAsync(cancellation);
        var vault = request.Vault?.Trim() ?? "";
        var mailboxId = request.MailboxId?.Trim() ?? "";

        if (!senders.Any(sender => IsMailbox(sender, vault, mailboxId)))
            return Outcome<MailSendersSummary>.Failure(Problem.Invalid($"Mailbox {mailboxId} of {vault} can't send mail: choose one of the mailboxes that can."));

        await GlobalSettings.SaveAsync(db, MailDefaultSetting.Key, new MailDefaultSetting { Vault = vault, MailboxId = mailboxId }, cancellation);

        return Outcome<MailSendersSummary>.Success(await SummaryAsync(cancellation));
    }

    private async Task<List<MailSenderRow>> SendersAsync(CancellationToken cancellation)
    {
        var vaults = await settings.OfAllVaultsAsync(cancellation);

        return vaults.SelectMany(vault => vault.Settings.Mailboxes.Where(mailbox => mailbox.CanSend()).Select(mailbox => RowOf(vault.Vault, mailbox))).ToList();
    }

    private static MailSenderRow RowOf(string vault, MailboxConnection mailbox) => new(vault, mailbox.Id, mailbox.Name, mailbox.Kind, mailbox.Account);

    private static MailSenderRow? DefaultOf(List<MailSenderRow> senders, MailDefaultSetting? chosen)
    {
        var chosenSender = chosen is null ? null : senders.FirstOrDefault(sender => IsMailbox(sender, chosen.Vault, chosen.MailboxId));

        if (chosenSender is not null)
            return chosenSender;

        return senders.Count == 1 ? senders[0] : null;
    }

    private static bool IsMailbox(MailSenderRow sender, string vault, string mailboxId) => sender.Vault == vault && sender.MailboxId == mailboxId;
}
