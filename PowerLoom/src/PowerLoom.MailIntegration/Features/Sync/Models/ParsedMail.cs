using MimeKit;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Sync.Models;

// The parts of a fetched mail the sync needs: who sent it, what it is about, its bodies (the link job reads them), and the DMARC verdict
// (DmarcVerdict). The From address can be forged; the verdict is the only evidence there is, and it is only as good as the receiving server.
public sealed record ParsedMail(string Subject, string From, string? Html, string? Text, string Dmarc)
{
    public static ParsedMail Of(byte[] eml, MailboxConnection mailbox)
    {
        using var stream = new MemoryStream(eml);

        var message = MimeMessage.Load(stream);

        return new ParsedMail(message.Subject?.Trim() ?? "", message.From.Mailboxes.FirstOrDefault()?.Address ?? "", NullIfBlank(message.HtmlBody), NullIfBlank(message.TextBody), DmarcVerdict.Of(message, mailbox));
    }

    // Safe Links in Outlook mails wrap the link, so the marker is looked for in the encoded text too.
    public bool MayNameWorkItems => Contains(Html, "_workitems") || Contains(Text, "_workitems");

    private static bool Contains(string? body, string marker) => body is not null && body.Contains(marker, StringComparison.OrdinalIgnoreCase);

    private static string? NullIfBlank(string? text) => string.IsNullOrWhiteSpace(text) ? null : text;
}
