using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace PowerLoom.Infrastructure.Untrusted;

// Spotlighting (design powerloom-untrusted-input, layer 6): text PowerLoom didn't write reaches a prompt only inside an
// `external` block whose boundary the writer can't guess. Every boundary marker is removed from the text first, so the
// text can neither close its own block nor open a new one.
public static partial class ExternalText
{
    private const int BoundaryBytes = 8;

    public static string Fence(string text, string source)
    {
        if (!SourcePattern().IsMatch(source))
            throw new ArgumentException($"A fence source is a short kebab-case name, not \"{source}\".", nameof(source));

        var boundary = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(BoundaryBytes));

        return $"<<external id={boundary} source={source}>>\n{WithoutMarkers(text)}\n<<end {boundary}>>";
    }

    // Removing one marker can join its neighbours into a new one ("<<<<endend"), so it repeats until none is left.
    private static string WithoutMarkers(string text)
    {
        var cleaned = text;
        string previous;

        do
        {
            previous = cleaned;
            cleaned = MarkerPattern().Replace(previous, "");
        }
        while (cleaned != previous);

        return cleaned;
    }

    [GeneratedRegex("<<(external|end)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex MarkerPattern();

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex SourcePattern();
}
