using MimeKit;
using PowerLoom.Infrastructure.Text;

namespace PowerLoom.Infrastructure.Attachments;

// A mail file (.eml) as the text agents read: the headers that matter, then the body (the plain-text part, or the HTML part as Markdown).
// The mail's own attachments are not in it; a mail task carries them as files of their own.
public static class EmlText
{
    public static string Read(byte[] bytes)
    {
        using var stream = new MemoryStream(bytes);

        return Text(MimeMessage.Load(stream));
    }

    public static string Text(MimeMessage mail)
    {
        var headers = new[] { $"From: {mail.From}", $"To: {mail.To}", $"Cc: {mail.Cc}", $"Date: {mail.Date:u}", $"Subject: {mail.Subject}" };
        var kept = headers.Where(line => line.Split(": ", 2)[1].Length > 0);

        return $"{string.Join("\n", kept)}\n\n{BodyOf(mail)}";
    }

    private static string BodyOf(MimeMessage mail)
    {
        if (!string.IsNullOrWhiteSpace(mail.TextBody))
            return mail.TextBody;

        return string.IsNullOrWhiteSpace(mail.HtmlBody) ? "" : HtmlMarkdown.Convert(mail.HtmlBody);
    }
}
