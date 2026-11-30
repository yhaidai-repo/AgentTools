using System.Net;
using System.Net.Sockets;
using MailKit.Security;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Client.Imap;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// What the sync path says when the IMAP server can't be used: the cause (sign-in, TLS, unreachable) and never the password.
public sealed class MailImapFailureTests
{
    private const string Password = "abcdefghijklmnop";

    [Fact]
    public void A_refused_sign_in_says_so_with_the_app_password_hint()
    {
        var message = FailureOf(new AuthenticationException("Invalid credentials (Failure)"));

        Assert.Contains("refused the sign-in for me", message);
        Assert.Contains("app password", message);
        Assert.DoesNotContain("TLS is required", message);
        Assert.DoesNotContain(Password, message);
    }

    [Fact]
    public void A_failed_tls_handshake_keeps_the_tls_wording()
    {
        var message = FailureOf(new SslHandshakeException("handshake failed", new IOException("x")));

        Assert.Contains("secure connection to imap.example.com:993 failed", message);
        Assert.Contains("TLS is required", message);
        Assert.DoesNotContain(Password, message);
    }

    [Fact]
    public void A_socket_failure_says_the_server_could_not_be_reached()
    {
        var message = FailureOf(new SocketException((int)SocketError.ConnectionRefused));

        Assert.StartsWith("IMAP: Can't reach imap.example.com:993", message);
        Assert.DoesNotContain("TLS is required", message);
        Assert.DoesNotContain(Password, message);
    }

    [Fact]
    public void A_smtp_failure_names_the_protocol_in_front_of_the_server()
    {
        var message = MailAttempt.Describe("SMTP", "smtp.example.com:587", "me", new SocketException((int)SocketError.ConnectionRefused), "check the port");

        Assert.StartsWith("SMTP: Can't reach smtp.example.com:587", message);
        Assert.StartsWith("SMTP: smtp.example.com:587 didn't answer", MailAttempt.Describe("SMTP", "smtp.example.com:587", "me", new TimeoutException(), "check the port"));
    }

    [Fact]
    public async Task A_real_connection_to_a_closed_port_says_the_server_could_not_be_reached()
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);

        listener.Start();

        var port = ((IPEndPoint)listener.LocalEndpoint).Port;

        listener.Stop();

        var mailbox = new MailboxConnection { ImapHost = "127.0.0.1", ImapPort = port, ImapUser = "me", ImapPassword = Password };
        var error = await Assert.ThrowsAsync<MailRequestException>(() => new MailKitImapSessions().OpenAsync(mailbox, CancellationToken.None));

        Assert.StartsWith($"IMAP: Can't reach 127.0.0.1:{port}", error.Message);
        Assert.DoesNotContain(Password, error.Message);
    }

    private static string FailureOf(Exception error)
    {
        return MailAttempt.Describe("IMAP", "imap.example.com:993", "me", error, "TLS is required and the password is never sent without it: check the security and the port (TLS: IMAP 993).");
    }
}
