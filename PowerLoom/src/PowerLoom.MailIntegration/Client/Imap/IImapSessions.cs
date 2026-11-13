using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client.Imap;

// Opens a session for an IMAP mailbox: connects, signs in with its app password and opens its folder (the Inbox when it names none).
// Throws MailRequestException with the reason when it can't.
public interface IImapSessions
{
    Task<IImapSession> OpenAsync(MailboxConnection mailbox, CancellationToken cancellation);
}
