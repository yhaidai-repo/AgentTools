using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

// Sends PowerLoom's own mail from a mailbox that can send (MailboxConnection.CanSend). A refused sign-in or an unreachable server is an
// answer (MailServerCheck), not an exception.
public interface IMailSender
{
    Task<MailServerCheck> SendAsync(MailboxConnection mailbox, OutgoingMail mail, CancellationToken cancellation);
}
