using MailKit;
using MailKit.Security;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

// Connecting and signing in to a mailbox's SMTP server: the IMAP user and app password, TLS or STARTTLS, never plain text.
public static class MailKitClients
{
    // A server that keeps quiet longer holds the request; MailKit's own default is two minutes.
    public const int TimeoutSeconds = 20;

    public static async Task SignInSmtpAsync(MailService client, MailboxConnection mailbox, SecureSocketOptions security, CancellationToken cancellation)
    {
        client.Timeout = TimeoutSeconds * 1000;

        await client.ConnectAsync(mailbox.SmtpHost, mailbox.SmtpPort, security, cancellation);
        await client.AuthenticateAsync(mailbox.ImapUser, mailbox.ImapPassword, cancellation);
    }
}
