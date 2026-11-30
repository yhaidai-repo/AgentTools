using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Trusted;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Senders;

// The one way PowerLoom's own mail leaves: only to a trusted address (TrustedAddresses.MaySendToAsync), from the mailbox it was given.
// The one exception is SendToOwnAddressAsync: the mailbox's own account address, which needs no trust and can't reach anyone else.
public sealed class TrustedSends(TrustedAddresses trusted, IMailSender sender)
{
    public async Task<Outcome<MailServerCheck>> SendAsync(MailboxConnection mailbox, OutgoingMail mail, CancellationToken cancellation)
    {
        if (!await trusted.MaySendToAsync(mail.To, cancellation))
            return Outcome<MailServerCheck>.Failure(Problem.Conflict($"{mail.To} isn't a trusted address: PowerLoom sends its own mail only to trusted addresses."));

        return Outcome<MailServerCheck>.Success(await sender.SendAsync(mailbox, mail, cancellation));
    }

    public async Task<Outcome<MailServerCheck>> SendToOwnAddressAsync(MailboxConnection mailbox, OutgoingMail mail, CancellationToken cancellation)
    {
        if (!string.Equals(mail.To, mailbox.Account, StringComparison.OrdinalIgnoreCase))
            return Outcome<MailServerCheck>.Failure(Problem.Conflict($"{mail.To} isn't the address of mailbox {mailbox.Name}: only its own address may be sent to without being trusted."));

        return Outcome<MailServerCheck>.Success(await sender.SendAsync(mailbox, mail, cancellation));
    }
}
