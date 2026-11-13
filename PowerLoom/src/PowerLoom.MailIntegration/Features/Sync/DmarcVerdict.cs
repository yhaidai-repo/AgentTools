using System.Text;
using MimeKit;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Sync;

// The DMARC verdict of a mail (pass, fail, none; unknown without an Authentication-Results header) as the mailbox's own provider wrote it.
// The From address and every header of the mail can be forged by the sender, so the verdict is read defensively:
//   - only the TOPMOST Authentication-Results header counts (a receiving server prepends its own; the sender's sit below it);
//   - its authserv-id must be the mailbox provider's (MailProviders.TrustsAuthservId), else the verdict is none;
//   - the header is split into results on ';' outside (comments) and "quoted strings", so a sender-controlled value (the envelope
//     sender in a comment, say) can't start a result of its own, and the result is the one whose METHOD is exactly `dmarc`;
//   - exactly one such result must exist, and only `pass` and `fail` are taken: anything else is none, so "require pass" refuses it.
public static class DmarcVerdict
{
    public static string Of(MimeMessage message, MailboxConnection mailbox)
    {
        var header = message.Headers.FirstOrDefault(entry => entry.Field.Equals("Authentication-Results", StringComparison.OrdinalIgnoreCase));

        return header is null ? "unknown" : VerdictOf(header.Value, mailbox);
    }

    public static string VerdictOf(string headerValue, MailboxConnection mailbox)
    {
        var segments = Segments(headerValue);
        var hasAuthservId = segments.Count > 0 && !segments[0].Contains('=');
        var authservId = hasAuthservId ? segments[0].Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() : null;

        if (!MailProviders.TrustsAuthservId(mailbox, authservId))
            return "none";

        var dmarc = segments.Skip(hasAuthservId ? 1 : 0).Where(segment => MethodOf(segment) == "dmarc").ToList();

        return dmarc.Count == 1 ? ResultOf(dmarc[0]) : "none";
    }

    private static string MethodOf(string segment)
    {
        var equals = segment.IndexOf('=');

        return equals < 0 ? "" : segment[..equals].Trim().ToLowerInvariant();
    }

    private static string ResultOf(string segment)
    {
        var result = segment[(segment.IndexOf('=') + 1)..].Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault()?.ToLowerInvariant();

        return result is "pass" or "fail" ? result : "none";
    }

    // Splits on ';' outside comments and quoted strings; the comments (which may nest) are dropped.
    internal static List<string> Segments(string value)
    {
        var segments = new List<string>();
        var current = new StringBuilder();
        var depth = 0;
        var quoted = false;

        for (var index = 0; index < value.Length; index++)
        {
            var character = value[index];

            if (depth == 0 && quoted)
            {
                quoted = StaysQuoted(value, ref index, current);

                continue;
            }

            switch (character)
            {
                case '\\' when index + 1 < value.Length && depth > 0:
                    index++;
                    break;
                case '(':
                    depth++;
                    break;
                case ')' when depth > 0:
                    depth--;
                    break;
                case '"' when depth == 0:
                    quoted = true;
                    current.Append(character);
                    break;
                case ';' when depth == 0:
                    segments.Add(current.ToString().Trim());
                    current.Clear();
                    break;
                default:
                    if (depth == 0)
                        current.Append(character);

                    break;
            }
        }

        segments.Add(current.ToString().Trim());

        return segments;
    }

    // Inside a quoted string: everything is kept, a backslash escapes the next character, an unescaped quote ends the string.
    private static bool StaysQuoted(string value, ref int index, StringBuilder current)
    {
        var character = value[index];

        current.Append(character);

        if (character == '\\' && index + 1 < value.Length)
        {
            current.Append(value[++index]);

            return true;
        }

        return character != '"';
    }
}
