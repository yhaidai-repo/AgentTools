using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Senders;

// The "send a test mail" of a mailbox: one short mail to the mailbox's own address and nowhere else, so the sending settings can be tried.
public sealed class TestMails(MailSettingsStore settings, TrustedSends sends)
{
    public async Task<Outcome<MailServerCheck>> SendAsync(string vault, string id, CancellationToken cancellation)
    {
        var mailbox = (await settings.ReadAsync(vault, cancellation)).Mailboxes.SingleOrDefault(entry => entry.Id == id);
        var problem = ProblemOf(mailbox, vault, id);

        if (problem is not null)
            return Outcome<MailServerCheck>.Failure(problem);

        var mail = new OutgoingMail(mailbox!.Account, "PowerLoom test mail", $"This mail was sent from the mailbox \"{mailbox.Name}\" to try its SMTP settings.");

        return await sends.SendToOwnAddressAsync(mailbox, mail, cancellation);
    }

    private static Problem? ProblemOf(MailboxConnection? mailbox, string vault, string id)
    {
        if (mailbox is null)
            return Problem.NotFound($"Mailbox {id} isn't connected to {vault}.");

        if (!mailbox.CanSend())
            return Problem.Conflict($"Mailbox {mailbox.Name} can't send mail: it needs an IMAP sign-in and an SMTP host.");

        return MailAddresses.IsBare(mailbox.Account) ? null : Problem.Conflict($"The account {mailbox.Account} of {mailbox.Name} isn't a mail address, so there is nowhere to send a test mail to.");
    }
}
