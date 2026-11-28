using MimeKit;

namespace PowerLoom.MailIntegration.Features.Replies;

// Mail a machine or a list sent gets no reply: answering it could set two machines mailing each other. PowerLoom's own reply says it is
// automatic too (RFC 3834), so the other side can hold back in the same way.
public static class AutomaticMail
{
    public const string AutoSubmittedHeader = "Auto-Submitted";
    public const string AutoReplied = "auto-replied";

    private const string NotSubmittedAutomatically = "no";
    private const string PrecedenceHeader = "Precedence";

    private static readonly string[] BulkPrecedences = ["bulk", "junk", "list", "auto_reply"];

    public static bool Is(MimeMessage message)
    {
        var isAutoSubmitted = ValuesOf(message, AutoSubmittedHeader).Any(value => value != NotSubmittedAutomatically);

        return isAutoSubmitted || ValuesOf(message, PrecedenceHeader).Any(value => BulkPrecedences.Contains(value));
    }

    // Each header of that name, without its parameters.
    private static IEnumerable<string> ValuesOf(MimeMessage message, string name)
    {
        return message.Headers
            .Where(header => header.Field.Equals(name, StringComparison.OrdinalIgnoreCase))
            .Select(header => header.Value.Split(';')[0].Trim().ToLowerInvariant());
    }
}
