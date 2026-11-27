using MimeKit;

namespace PowerLoom.Api.Tests.Mail;

// Raw mails (.eml) for the fake mailboxes. `authenticationResults` is the header the receiving server would add; several lines are several
// headers, the topmost first (a sender's own header sits below the receiving server's).
internal static class TestEml
{
    public static byte[] Build(string subject, string from, string text, string? html = null, string? authenticationResults = null, params (string Name, string Type, byte[] Bytes)[] attachments)
    {
        var message = new MimeMessage();

        message.From.Add(MailboxAddress.Parse(from));
        message.To.Add(MailboxAddress.Parse("me@mailbox.test"));
        message.Subject = subject;
        message.Date = DateTimeOffset.UtcNow;

        foreach (var header in authenticationResults?.Split('\n') ?? [])
            message.Headers.Add("Authentication-Results", header);

        var body = new BodyBuilder { TextBody = text, HtmlBody = html };

        foreach (var attachment in attachments)
            body.Attachments.Add(attachment.Name, attachment.Bytes, ContentType.Parse(attachment.Type));

        message.Body = body.ToMessageBody();

        using var stream = new MemoryStream();

        message.WriteTo(stream);

        return stream.ToArray();
    }
}
