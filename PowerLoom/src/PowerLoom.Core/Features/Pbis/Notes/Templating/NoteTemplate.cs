using System.Text.RegularExpressions;

namespace PowerLoom.Features.Pbis.Notes.Templating;

// Fills a note template. `{{name}}` is replaced by the value; `{{?name}}…{{/name}}` stays only when the value is not empty
// (a blank value or the "–" a renderer writes for a missing one). A name no value is given for stays as written, so a typo in
// a template is easy to see.
public static partial class NoteTemplate
{
    public static string Fill(string template, IReadOnlyDictionary<string, string> values)
    {
        var withBlocks = Block().Replace(template, match => IsFilled(values, match.Groups[1].Value) ? match.Groups[2].Value : "");

        return Placeholder().Replace(withBlocks, match => values.TryGetValue(match.Groups[1].Value, out var value) ? value : match.Value);
    }

    private static bool IsFilled(IReadOnlyDictionary<string, string> values, string name)
    {
        return values.TryGetValue(name, out var value) && !string.IsNullOrWhiteSpace(value) && value != NoteText.Empty;
    }

    [GeneratedRegex(@"\{\{\?(\w+)\}\}([\s\S]*?)\{\{/\1\}\}")]
    private static partial Regex Block();

    [GeneratedRegex(@"\{\{\s*(\w+)\s*\}\}")]
    private static partial Regex Placeholder();
}
