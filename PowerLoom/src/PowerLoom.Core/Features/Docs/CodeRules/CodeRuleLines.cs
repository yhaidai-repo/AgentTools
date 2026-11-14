using System.Text.RegularExpressions;
using PowerLoom.Features.Docs.CodeRules.Models;

namespace PowerLoom.Features.Docs.CodeRules;

// The lines of a code rules note with their offsets, and its `## <Category>` sections. Offsets point into the note as it is, so a record
// can be cut out or replaced with its line endings intact; a heading inside a fenced code block is no heading.
public static partial class CodeRuleLines
{
    public static IReadOnlyList<CodeRuleLine> Scan(string note)
    {
        var lines = new List<CodeRuleLine>();
        string? open = null;

        foreach (Match match in LinePattern().Matches(note))
        {
            var text = match.Value.TrimEnd('\n').TrimEnd('\r');
            var fenced = open is not null || OpeningFence().IsMatch(text);

            open = FenceAfter(open, text);
            lines.Add(new CodeRuleLine(text, match.Index, match.Index + match.Length, fenced));
        }

        return lines;
    }

    public static IReadOnlyList<CodeRuleSection> Sections(string note)
    {
        var headings = Scan(note).Where(line => !line.Fenced && SectionHeading().IsMatch(line.Text)).ToList();

        return headings.Select((line, index) => new CodeRuleSection(SectionHeading().Match(line.Text).Groups[1].Value, line.Start, index + 1 < headings.Count ? headings[index + 1].Start : note.Length)).ToList();
    }

    // The fence that is open after this line: the one it opens, or none once it closes the open one.
    private static string? FenceAfter(string? open, string text)
    {
        if (open is null)
            return OpeningFence().Match(text) is { Success: true } opening ? opening.Groups[1].Value : null;

        return Closes(open, text) ? null : open;
    }

    private static bool Closes(string open, string text)
    {
        var closing = ClosingFence().Match(text);

        return closing.Success && closing.Groups[1].Value[0] == open[0] && closing.Groups[1].Value.Length >= open.Length;
    }

    [GeneratedRegex(@"[^\n]*\n|[^\n]+$")]
    private static partial Regex LinePattern();

    [GeneratedRegex(@"^ {0,3}(`{3,}|~{3,})")]
    private static partial Regex OpeningFence();

    [GeneratedRegex(@"^ {0,3}(`{3,}|~{3,})[ \t]*$")]
    private static partial Regex ClosingFence();

    [GeneratedRegex(@"^## (.+?)\s*$")]
    private static partial Regex SectionHeading();
}
