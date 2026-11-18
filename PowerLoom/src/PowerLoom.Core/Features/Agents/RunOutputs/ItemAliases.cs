using System.Text.RegularExpressions;

namespace PowerLoom.Features.Agents.RunOutputs;

// Text the runner wrote before the step's items were numbered: `new:<n>` names the n-th created task and `@item.<name>` any item
// the step makes. An alias that names nothing (yet) is left as it is.
public static partial class ItemAliases
{
    public static string Resolve(string text, IReadOnlyDictionary<string, string> aliases)
    {
        return aliases.Count == 0 ? text : Token().Replace(text, match => aliases.GetValueOrDefault(match.Value, match.Value));
    }

    // Whether the text still names an item that was never made.
    public static bool HasUnresolved(string text) => Token().IsMatch(text);

    [GeneratedRegex(@"new:\d+|@item\.[\w-]+")]
    private static partial Regex Token();
}
