using MailKit.Security;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// The real sender with the connection security switched off, for the fake SMTP server on this machine; the real one never sends the
// password unencrypted.
internal sealed class PlainTextMailSender : MailKitMailSender
{
    protected override SecureSocketOptions SocketOptionsOf(MailboxConnection mailbox) => SecureSocketOptions.None;
}
