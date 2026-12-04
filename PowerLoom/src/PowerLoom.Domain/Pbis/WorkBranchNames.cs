using System.Text.RegularExpressions;

namespace PowerLoom.Domain.Pbis;

// The work branch naming policy, as the powerloom-create-branch skill states it (the one place the rule lives; KI-030): <type>/<id>-<short-description>.
// The type is bugfix for a Bug item and feature otherwise, unless the PBI's branch is set with another type; the description is a few words
// of the title in their own case, letters, digits and '-' only, other ids and filler left out, never all of a long one.
public static partial class WorkBranchNames
{
    public const string Feature = "feature";

    public const string Improvement = "improvement";

    public const string Bugfix = "bugfix";

    public static readonly IReadOnlyList<string> Types = [Feature, Improvement, Bugfix];

    private const int SlugLimit = 40;

    private const int WordLimit = 5;

    private const int BranchLimit = 200;

    // A word marked as an id ("#30255") names another item; a bare number is part of the title ("Release 2026") unless it is the item's own id.
    private const char IdMark = '#';

    // Words that say nothing about the work; a title made only of them keeps them.
    private static readonly HashSet<string> Filler = new(["a", "an", "the", "and", "or", "of", "to", "for", "in", "on", "at", "with", "by", "from", "as", "is", "be"], StringComparer.OrdinalIgnoreCase);

    // A title with no letters or digits it can use still gets a description, so the name follows the policy.
    private const string FallbackSlug = "work";

    public static string Build(int adoId, string itemType, string title, string? type = null)
    {
        var slug = Slug(title, adoId);

        return $"{type ?? TypeFor(itemType)}/{adoId}-{(slug.Length == 0 ? FallbackSlug : slug)}";
    }

    public static string TypeFor(string itemType)
    {
        return itemType.Equals(BugRule.ReportedType, StringComparison.OrdinalIgnoreCase) ? Bugfix : Feature;
    }

    // Words of the title in their own case joined with '-': at most WordLimit of them and SlugLimit characters, other ids and filler left out.
    public static string Slug(string title, int? adoId = null)
    {
        var words = MeaningfulWords(title, adoId).Take(WordLimit).Select(word => word.Length > SlugLimit ? word[..SlugLimit] : word).ToList();

        return string.Join('-', words.TakeWhile((_, index) => JoinedLength(words, index) <= SlugLimit));
    }

    // Why a branch someone sets breaks the policy: a known type, the id of the item itself or of the top of its parents, and
    // words of letters and digits in any case joined with '-' (a branch made by the skill keeps the title's case). Null when it follows it.
    public static string? PolicyProblem(string branch, int adoId, int ownerId)
    {
        if (branch.Length > BranchLimit)
            return $"The branch name is longer than {BranchLimit} characters.";

        var match = PolicyName().Match(branch);

        if (!match.Success)
            return $"\"{branch}\" doesn't follow <type>/<id>-<short-description>: a type of {string.Join(", ", Types)}, the id, then words of letters and digits joined with '-'.";

        var named = match.Groups["id"].Value;

        if (named == adoId.ToString() || named == ownerId.ToString())
            return null;

        return adoId == ownerId ? $"\"{branch}\" names item {named}; this work is on the branch of item {ownerId}." : $"\"{branch}\" names item {named}; name item {adoId} (its own branch) or item {ownerId} (the top of its parents).";
    }

    public static string? TypeProblem(string type)
    {
        return Types.Contains(type) ? null : $"\"{type}\" isn't a branch type: use {string.Join(", ", Types)}.";
    }

    // A '&', an apostrophe or other mark inside a word is dropped, not a break ("R&B" -> "RB"); spaces and separators split words.
    private static IEnumerable<string> MeaningfulWords(string title, int? adoId)
    {
        var words = WordBreak().Split(title).Where(word => !IsId(word, adoId)).Select(word => NotInWord().Replace(word, "")).Where(word => word.Length > 0).ToList();
        var meaningful = words.Where(word => !Filler.Contains(word)).ToList();

        return meaningful.Count > 0 ? meaningful : words;
    }

    private static bool IsId(string word, int? adoId)
    {
        return word.StartsWith(IdMark) || (adoId is { } own && word == own.ToString());
    }

    // The length of the first index + 1 words joined with '-'.
    private static int JoinedLength(List<string> words, int index)
    {
        return words.Take(index + 1).Sum(word => word.Length) + index;
    }

    [GeneratedRegex(@"[\s\-_/\.:;|]+")]
    private static partial Regex WordBreak();

    [GeneratedRegex("[^A-Za-z0-9]+")]
    private static partial Regex NotInWord();

    [GeneratedRegex("^(?<type>feature|improvement|bugfix)/(?<id>[0-9]+)-[A-Za-z0-9]+(-[A-Za-z0-9]+)*$")]
    private static partial Regex PolicyName();
}
