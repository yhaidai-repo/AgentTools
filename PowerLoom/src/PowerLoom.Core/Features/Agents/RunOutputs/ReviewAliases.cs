using System.Text.RegularExpressions;

namespace PowerLoom.Features.Agents.RunOutputs;

// Text the runner wrote before the step's ids and counts existed: `new:<n>` names the step's n-th new review comment,
// `{blocking}` the unresolved blocker and major comments. `{unresolved}` is the name this placeholder had before only
// blocker and major comments blocked: text an older runner or a stored prompt still writes with it gets the same count.
public static partial class ReviewAliases
{
    public static string Resolve(string text, IReadOnlyList<string> addedIds, int blocking)
    {
        var withIds = NewComment().Replace(text, match => int.Parse(match.Groups[1].Value) is var number && number >= 1 && number <= addedIds.Count ? addedIds[number - 1] : match.Value);

        return withIds.Replace("{blocking}", blocking.ToString()).Replace("{unresolved}", blocking.ToString());
    }

    [GeneratedRegex(@"new:(\d+)")]
    private static partial Regex NewComment();
}
