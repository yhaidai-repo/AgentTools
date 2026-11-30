using System.Net.Sockets;
using MailKit;
using MailKit.Security;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

// One call to a mailbox's SMTP server: a refused sign-in, an unreachable host or a broken TLS setup is an answer for the page, not an
// exception. MailKit throws NotSupportedException when STARTTLS or a sign-in is asked of a server that offers neither.
public static class MailAttempt
{
    public static async Task<MailServerCheck> RunAsync(string protocol, MailboxConnection mailbox, Func<Task<string>> attempt)
    {
        try
        {
            return new MailServerCheck(true, await attempt());
        }
        catch (Exception error) when (IsExpected(error))
        {
            return new MailServerCheck(false, Describe(protocol, mailbox, error));
        }
    }

    public static bool IsExpected(Exception error)
    {
        return error is AuthenticationException or SslHandshakeException or SocketException or TimeoutException or IOException or ProtocolException or CommandException or NotSupportedException;
    }

    private static string Describe(string protocol, MailboxConnection mailbox, Exception error)
    {
        var server = $"{mailbox.SmtpHost}:{mailbox.SmtpPort}";

        return Describe(protocol, server, mailbox.ImapUser, error, "check the security and the port (TLS: SMTP 465; STARTTLS: SMTP 587).");
    }

    // The one classification of a failed call to a mail server, for SMTP and IMAP; the text never holds the password.
    public static string Describe(string protocol, string server, string user, Exception error, string tlsAdvice)
    {
        return error switch
        {
            AuthenticationException => $"{protocol} at {server} refused the sign-in for {user}. Gmail, Yahoo and iCloud take an app password, not the account password.",
            SslHandshakeException => $"{protocol}: the secure connection to {server} failed: {tlsAdvice}",
            SocketException socket => $"{protocol}: Can't reach {server}: {socket.Message}",
            TimeoutException => $"{protocol}: {server} didn't answer within {MailKitClients.TimeoutSeconds} seconds.",
            NotSupportedException => $"{protocol} at {server} doesn't offer what the settings ask for ({error.Message}): check the security choice and that the server takes a sign-in.",
            _ => $"{protocol} at {server} failed: {error.Message}",
        };
    }
}
