using System.Text.RegularExpressions;

namespace PowerLoom.Features.Docs.CodeRules;

// The header lines every code rules note carries: "one rule, one place" (a global rule is never repeated in a repo's note) and the pointer to the
// report template. A note written before a line existed gets the missing lines once, before its first section or record; a note that has them
// is returned as it is, so running this again changes nothing. The note's line endings and the rest of its text stay as they were.
public static partial class CodeRuleHeader
{
    public static string WithLines(string note, string scope)
    {
        var missing = new[] { (CodeRuleRender.OneRuleOnePlaceMarker, CodeRuleRender.OneRuleOnePlace(scope)), (CodeRuleRender.ReportPointerMarker, CodeRuleRender.ReportPointer) }
            .Where(line => !note.Contains(line.Item1, StringComparison.Ordinal))
            .Select(line => line.Item2)
            .ToList();

        return missing.Count == 0 ? note : Inserted(note, missing);
    }

    private static string Inserted(string note, IReadOnlyList<string> lines)
    {
        var eol = CodeRuleEdits.EolOf(note);
        var rule = string.Join(eol, lines);
        var first = CodeRuleLines.Scan(note).FirstOrDefault(line => !line.Fenced && AnyHeading().IsMatch(line.Text));

        if (first is null)
            return $"{note.TrimEnd()}{eol}{eol}{rule}{eol}";

        return $"{note[..first.Start].TrimEnd()}{eol}{eol}{rule}{eol}{eol}{note[first.Start..]}";
    }

    [GeneratedRegex(@"^##+ \S")]
    private static partial Regex AnyHeading();
}
