using System.Text;
using MimeKit;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Features.Sync.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Sync;

// The DMARC verdict of a mail (pass, fail, none; unknown without an Authentication-Results header) as the mailbox's own provider wrote it.
// The From address and every header of the mail can be forged by the sender, so the verdict is read defensively:
//   - only the TOPMOST Authentication-Results header counts (a receiving server prepends its own; the sender's sit below it);
//   - its authserv-id must be the mailbox provider's (MailProviders.TrustsAuthservId), else the verdict is none;
//   - the header is split into results on ';' outside (comments) and "quoted strings", so a sender-controlled value (the envelope
//     sender in a comment, say) can't start a result of its own, and the result is the one whose METHOD is exactly `dmarc`;
//   - exactly one such result must exist, and only `pass` and `fail` are taken: anything else is none, so "require pass" refuses it.
// VerifySender reads the same header the same way for the trusted-sender check: DMARC pass for the From domain, or a DKIM pass signed
// by exactly that domain (aligned DKIM: a domain without a DMARC policy gets dmarc=none even for a genuine mail). SPF alone never counts:
// it checks the envelope sender, which the From header needn't match.
public static class DmarcVerdict
{
    private const string HeaderName = "Authentication-Results";

    public static string Of(MimeMessage message, MailboxConnection mailbox)
    {
        var header = TopmostHeader(message);

        return header is null ? "unknown" : VerdictOf(header.Value, mailbox);
    }

    public static string VerdictOf(string headerValue, MailboxConnection mailbox)
    {
        var results = ProviderResults(headerValue, mailbox);

        if (results is null)
            return "none";

        var dmarc = ResultsOf(results, "dmarc");

        return dmarc.Count == 1 ? ResultOf(dmarc[0]) : "none";
    }

    public static SenderVerification VerifySender(MimeMessage message, MailboxConnection mailbox, string domain)
    {
        var header = TopmostHeader(message);

        if (header is null)
            return new SenderVerification(false, "The mail has no Authentication-Results header from the mailbox's provider.");

        var results = ProviderResults(header.Value, mailbox);

        if (results is null)
            return new SenderVerification(false, "The topmost Authentication-Results header was not written by the mailbox's provider.");

        if (DmarcPassesFor(results, domain))
            return new SenderVerification(true, $"DMARC passed for {domain}.");

        if (ResultsOf(results, "dkim").Any(result => IsDkimPassSignedBy(result, domain)))
            return new SenderVerification(true, $"a DKIM signature of {domain} passed.");

        return new SenderVerification(false, $"Neither DMARC nor a DKIM signature of {domain} passed at the mailbox's provider.");
    }

    private static Header? TopmostHeader(MimeMessage message)
    {
        return message.Headers.FirstOrDefault(entry => entry.Field.Equals(HeaderName, StringComparison.OrdinalIgnoreCase));
    }

    // The results of the header (the segments after its authserv-id), or null when the mailbox's provider didn't write it.
    private static List<string>? ProviderResults(string headerValue, MailboxConnection mailbox)
    {
        var segments = Segments(headerValue);
        var hasAuthservId = segments.Count > 0 && !segments[0].Contains('=');
        var authservId = hasAuthservId ? segments[0].Split(' ', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() : null;

        if (!MailProviders.TrustsAuthservId(mailbox, authservId))
            return null;

        return segments.Skip(hasAuthservId ? 1 : 0).ToList();
    }

    private static List<string> ResultsOf(List<string> results, string method)
    {
        return results.Where(segment => MethodOf(segment) == method).ToList();
    }

    // As for the verdict, exactly one DMARC result must exist; it must pass and name the From domain, once, in header.from.
    private static bool DmarcPassesFor(List<string> results, string domain)
    {
        var dmarc = ResultsOf(results, "dmarc");

        return dmarc.Count == 1 && ResultOf(dmarc[0]) == "pass" && SameDomain(SinglePropertyOf(Words(dmarc[0]), "header.from"), domain);
    }

    private static bool IsDkimPassSignedBy(string result, string domain)
    {
        var words = Words(result);

        return ResultWordOf(words) == "pass" && SameDomain(SigningDomainOf(words), domain);
    }

    // The signing domain is header.d; Gmail names it only in header.i ([user]@domain). A result naming either twice is not taken.
    private static string? SigningDomainOf(List<string> words)
    {
        var signedBy = PropertiesOf(words, "header.d");

        if (signedBy.Count > 0)
            return signedBy.Count == 1 ? signedBy[0] : null;

        var identity = SinglePropertyOf(words, "header.i");
        var at = identity?.LastIndexOf('@') ?? -1;

        return at < 0 ? null : identity![(at + 1)..];
    }

    private static string? SinglePropertyOf(List<string> words, string property)
    {
        var values = PropertiesOf(words, property);

        return values.Count == 1 ? values[0] : null;
    }

    private static List<string> PropertiesOf(List<string> words, string property)
    {
        var prefix = $"{property}=";

        return words.Where(word => word.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)).Select(word => word[prefix.Length..].Trim('"')).ToList();
    }

    private static bool SameDomain(string? named, string domain) => named is not null && string.Equals(named, domain, StringComparison.OrdinalIgnoreCase);

    // The first word of a result is `method=result`.
    private static string ResultWordOf(List<string> words)
    {
        var first = words.FirstOrDefault() ?? "";

        return first[(first.IndexOf('=') + 1)..].ToLowerInvariant();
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

    // Splits one result into its words on whitespace outside quoted strings, so a quoted value can't pose as a property of its own.
    private static List<string> Words(string segment)
    {
        var words = new List<string>();
        var current = new StringBuilder();
        var quoted = false;

        for (var index = 0; index < segment.Length; index++)
        {
            if (quoted)
            {
                quoted = StaysQuoted(segment, ref index, current);

                continue;
            }

            var character = segment[index];

            if (char.IsWhiteSpace(character))
            {
                EndWord(words, current);

                continue;
            }

            quoted = character == '"';
            current.Append(character);
        }

        EndWord(words, current);

        return words;
    }

    private static void EndWord(List<string> words, StringBuilder current)
    {
        if (current.Length == 0)
            return;

        words.Add(current.ToString());
        current.Clear();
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
