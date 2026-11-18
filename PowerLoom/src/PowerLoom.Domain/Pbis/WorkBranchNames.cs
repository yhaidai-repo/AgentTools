using System.Text.RegularExpressions;

namespace PowerLoom.Domain.Pbis;

// The work branch naming policy: <type>/<id>-<short-description>. The type is bugfix for a Bug item and feature otherwise, unless
// the PBI's branch is set with another type; the description is a few words of the title, never all of a long one.
public static partial class WorkBranchNames
{
    public const string Feature = "feature";

    public const string Improvement = "improvement";

    public const string Bugfix = "bugfix";

    public static readonly IReadOnlyList<string> Types = [Feature, Improvement, Bugfix];

    private const int SlugLimit = 40;

    private const int WordLimit = 5;

    private const int BranchLimit = 200;

    // Words that say nothing about the work; a title made only of them keeps them.
    private static readonly HashSet<string> Filler = ["a", "an", "the", "and", "or", "of", "to", "for", "in", "on", "at", "with", "by", "from", "as", "is", "be"];

    // A title with no letters or digits it can use still gets a description, so the name follows the policy.
    private const string FallbackSlug = "work";

    public static string Build(int adoId, string itemType, string title, string? type = null)
    {
        var slug = Slug(title);

        return $"{type ?? TypeFor(itemType)}/{adoId}-{(slug.Length == 0 ? FallbackSlug : slug)}";
    }

    public static string TypeFor(string itemType)
    {
        return itemType.Equals(BugRule.ReportedType, StringComparison.OrdinalIgnoreCase) ? Bugfix : Feature;
    }

    // Lowercase words of the title joined with '-': at most WordLimit of them and SlugLimit characters, filler left out.
    public static string Slug(string title)
    {
        var words = MeaningfulWords(title).Take(WordLimit).Select(word => word.Length > SlugLimit ? word[..SlugLimit] : word).ToList();

        return string.Join('-', words.TakeWhile((_, index) => JoinedLength(words, index) <= SlugLimit));
    }

    // Why a branch someone sets breaks the policy: a known type, the id of the item the branch belongs to (the top of its parents), and
    // lowercase words joined with '-'. Null when it follows it.
    public static string? PolicyProblem(string branch, int ownerId)
    {
        if (branch.Length > BranchLimit)
            return $"The branch name is longer than {BranchLimit} characters.";

        var match = PolicyName().Match(branch);

        if (!match.Success)
            return $"\"{branch}\" doesn't follow <type>/<id>-<short-description>: a type of {string.Join(", ", Types)}, the id, then lowercase words joined with '-'.";

        return match.Groups["id"].Value == ownerId.ToString() ? null : $"\"{branch}\" names item {match.Groups["id"].Value}; this work is on the branch of item {ownerId}.";
    }

    public static string? TypeProblem(string type)
    {
        return Types.Contains(type) ? null : $"\"{type}\" isn't a branch type: use {string.Join(", ", Types)}.";
    }

    private static IEnumerable<string> MeaningfulWords(string title)
    {
        var words = NotInSlug().Split(title.ToLowerInvariant()).Where(word => word.Length > 0).ToList();
        var meaningful = words.Where(word => !Filler.Contains(word)).ToList();

        return meaningful.Count > 0 ? meaningful : words;
    }

    // The length of the first index + 1 words joined with '-'.
    private static int JoinedLength(List<string> words, int index)
    {
        return words.Take(index + 1).Sum(word => word.Length) + index;
    }

    [GeneratedRegex("[^a-z0-9]+")]
    private static partial Regex NotInSlug();

    [GeneratedRegex("^(?<type>feature|improvement|bugfix)/(?<id>[0-9]+)-[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex PolicyName();
}
