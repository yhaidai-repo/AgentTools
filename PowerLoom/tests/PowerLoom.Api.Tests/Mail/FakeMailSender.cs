using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// The host's mail sender in the tests: keeps what was sent and from which mailbox, and can fail or hold a send open.
public sealed class FakeMailSender : IMailSender
{
    public List<OutgoingMail> Sent { get; } = [];

    // The mailbox each mail in Sent was sent from, in the same order.
    public List<MailboxConnection> SentFrom { get; } = [];

    // Set to make every send fail with this detail.
    public string? SendFailure { get; set; }

    // With SendFailure: the failed send may have reached the server.
    public bool FailureMayHaveBeenSent { get; set; }

    // A send answers only once this completes: holds one send open while a test makes another.
    public Task SendGate { get; set; } = Task.CompletedTask;

    public async Task<MailServerCheck> SendAsync(MailboxConnection mailbox, OutgoingMail mail, CancellationToken cancellation)
    {
        Sent.Add(mail);
        SentFrom.Add(mailbox);
        await SendGate;

        return SendFailure is null ? new MailServerCheck(true, $"Sent to {mail.To}.") : new MailServerCheck(false, SendFailure) { MayHaveBeenSent = FailureMayHaveBeenSent };
    }

    public void Reset()
    {
        Sent.Clear();
        SentFrom.Clear();
        SendFailure = null;
        FailureMayHaveBeenSent = false;
        SendGate = Task.CompletedTask;
    }
}
