using System.Text.RegularExpressions;

namespace PowerLoom.Features.Agents.RunOutputs;

// Text the runner wrote before the step's ids and counts existed: `new:<n>` names the step's n-th new review comment,
// `{unresolved}` the comments still waiting for a decision.
public static partial class ReviewAliases
{
    public static string Resolve(string text, IReadOnlyList<string> addedIds, int unresolved)
    {
        var withIds = NewComment().Replace(text, match => int.Parse(match.Groups[1].Value) is var number && number >= 1 && number <= addedIds.Count ? addedIds[number - 1] : match.Value);

        return withIds.Replace("{unresolved}", unresolved.ToString());
    }

    [GeneratedRegex(@"new:(\d+)")]
    private static partial Regex NewComment();
}
