using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
using MimeKit.Text;
using MimeKit.Utils;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

public class MailKitMailSender : IMailSender
{
    public async Task<MailServerCheck> SendAsync(MailboxConnection mailbox, OutgoingMail mail, CancellationToken cancellation)
    {
        var transfer = new SmtpTransfer();
        var check = await MailAttempt.RunAsync("SMTP", mailbox, () => DeliverAsync(mailbox, mail, transfer, cancellation));

        return check with { MayHaveBeenSent = !check.Ok && transfer.MayHaveArrived };
    }

    // The one place the security choice becomes socket options; only a test of the wire format on this machine replaces it.
    protected virtual SecureSocketOptions SocketOptionsOf(MailboxConnection mailbox) => SmtpSocketOptions.For(mailbox);

    private async Task<string> DeliverAsync(MailboxConnection mailbox, OutgoingMail mail, SmtpTransfer transfer, CancellationToken cancellation)
    {
        using var message = MessageOf(mailbox, mail);
        using var client = new SmtpClient();

        await MailKitClients.SignInSmtpAsync(client, mailbox, SocketOptionsOf(mailbox), cancellation);
        await SubmitAsync(client, message, transfer, cancellation);
        await DisconnectQuietlyAsync(client);

        return $"Sent to {mail.To} through {mailbox.SmtpHost}:{mailbox.SmtpPort}.";
    }

    private static async Task SubmitAsync(SmtpClient client, MimeMessage message, SmtpTransfer transfer, CancellationToken cancellation)
    {
        try
        {
            await client.SendAsync(message, cancellation, transfer);
        }
        catch (SmtpCommandException)
        {
            // The server answered with a refusal, so it did not take the mail.
            transfer.Refused();

            throw;
        }
    }

    private static async Task DisconnectQuietlyAsync(SmtpClient client)
    {
        try
        {
            await client.DisconnectAsync(true, CancellationToken.None);
        }
        catch (Exception)
        {
            // The server has taken the mail by now: a goodbye that fails must not report it as unsent.
        }
    }

    private static MimeMessage MessageOf(MailboxConnection mailbox, OutgoingMail mail)
    {
        var message = new MimeMessage();

        message.From.Add(new MailboxAddress("", mailbox.Account));
        message.To.Add(MailboxAddress.Parse(mail.To));
        message.Subject = mail.Subject;
        message.Body = BodyOf(mail);
        AddHeaders(message, mail.Headers);
        AddThreading(message, mail.InReplyTo);

        return message;
    }

    private static MimeEntity BodyOf(OutgoingMail mail)
    {
        var text = new TextPart(TextFormat.Plain) { Text = mail.Text };

        if (mail.Files.Count == 0)
            return text;

        var mixed = new Multipart("mixed") { text };

        foreach (var file in mail.Files)
        {
            mixed.Add(AttachmentOf(file));
        }

        return mixed;
    }

    private static MimePart AttachmentOf(OutgoingFile file)
    {
        return new MimePart(ContentType.Parse(file.MediaType))
        {
            Content = new MimeContent(new MemoryStream(file.Content, writable: false)),
            ContentDisposition = new ContentDisposition(ContentDisposition.Attachment),
            // Base64 keeps the bytes as they are: a text transfer encoding may rewrite line endings.
            ContentTransferEncoding = ContentEncoding.Base64,
            FileName = file.Name,
        };
    }

    // The id is another mail's, as received: MimeKit throws on one it can't read, so such a mail goes out unthreaded.
    private static void AddThreading(MimeMessage message, string? inReplyTo)
    {
        var messageId = inReplyTo is null ? null : MimeUtils.ParseMessageId(inReplyTo);

        if (messageId is null)
            return;

        message.InReplyTo = messageId;
        message.References.Add(messageId);
    }

    private static void AddHeaders(MimeMessage message, IReadOnlyDictionary<string, string> headers)
    {
        foreach (var header in headers)
        {
            message.Headers.Add(header.Key, header.Value);
        }
    }
}
