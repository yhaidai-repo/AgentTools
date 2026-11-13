using MailKit.Security;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client.Imap;

// How a mailbox connects: TLS from the first byte (port 993), or STARTTLS that must succeed. Never plain text: the app password is sent
// after this, so a server that offers no TLS is refused, not used unencrypted.
public static class ImapSecurity
{
    public static SecureSocketOptions For(MailboxConnection mailbox) => mailbox.ImapSsl ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTls;
}
