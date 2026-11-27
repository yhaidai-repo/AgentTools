using MailKit.Security;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

// TLS on connect or STARTTLS that must succeed, as ImapSecurity does for IMAP: a server that offers no TLS is refused, not used unencrypted.
public static class SmtpSocketOptions
{
    public static SecureSocketOptions For(MailboxConnection mailbox)
    {
        return mailbox.SmtpSecurity == SmtpSecurities.StartTls ? SecureSocketOptions.StartTls : SecureSocketOptions.SslOnConnect;
    }
}
