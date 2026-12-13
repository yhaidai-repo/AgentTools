using System.Text.RegularExpressions;

namespace PowerLoom.Features.Docs.Facts;

// Whether two proposed claims say the same thing, for the same fact proposed twice by different runs (2026-12-13). Rewordings of one claim
// share only 0.2 to 0.35 of their words, so a qualified code symbol both name (HmoInfo.IsExpired) links them when enough words match too;
// a different claim about the same symbol shares few words and stays a proposal of its own. The overlap thresholds were set on the real
// pair Q-042 and Q-045 (0.25 shared words): lowering SharedSymbolWordOverlap further would refuse claims that add something.
public static partial class FactClaimMatch
{
    public const double NearlyEqualWordOverlap = 0.8;
    public const double SharedSymbolWordOverlap = 0.25;

    private const int MinWordLength = 3;

    private static readonly HashSet<string> StopWords = ["the", "and", "for", "are", "this", "that", "with", "from", "what", "which", "should", "does", "how", "not", "its", "their", "there", "into", "any"];
    private static readonly HashSet<string> FileExtensions = ["cs", "ts", "tsx", "js", "json", "md", "yml", "sql"];

    public static bool IsSame(string first, string second)
    {
        return HasSameText(first, second) || WordOverlap(first, second) >= NearlyEqualWordOverlap || SharesSymbolWithOverlap(first, second);
    }

    private static bool SharesSymbolWithOverlap(string first, string second)
    {
        return SymbolsOf(first).Overlaps(SymbolsOf(second)) && WordOverlap(first, second) >= SharedSymbolWordOverlap;
    }

    private static bool HasSameText(string first, string second)
    {
        var normalized = NormalizedText(first);

        return normalized.Length > 0 && normalized == NormalizedText(second);
    }

    private static string NormalizedText(string text) => string.Join(' ', WordsOf(text));

    public static double WordOverlap(string first, string second)
    {
        var left = SignificantWordsOf(first);
        var right = SignificantWordsOf(second);
        var union = left.Union(right).Count();

        return union == 0 ? 0 : (double)left.Intersect(right).Count() / union;
    }

    private static HashSet<string> SignificantWordsOf(string text) => WordsOf(text).Where(IsSignificant).ToHashSet();

    private static bool IsSignificant(string word) => word.Length >= MinWordLength && !StopWords.Contains(word);

    private static IEnumerable<string> WordsOf(string text) => Words().Matches(text.ToLowerInvariant()).Select(match => match.Value);

    private static HashSet<string> SymbolsOf(string text) => Symbols().Matches(text.ToLowerInvariant()).Select(match => match.Value).Where(IsCodeSymbol).ToHashSet();

    private static bool IsCodeSymbol(string symbol) => !FileExtensions.Contains(symbol[(symbol.LastIndexOfAny(['.', ':']) + 1)..]);

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Words();

    [GeneratedRegex(@"[a-z_][a-z0-9_]+(?:(?:\.|::)[a-z_][a-z0-9_]+)+")]
    private static partial Regex Symbols();
}
