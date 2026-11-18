using System.Text.RegularExpressions;

namespace PowerLoom.Features.Docs.CodeRules;

// The "one rule, one place" line of a code rules note's header (a global rule is never repeated in a repo's note). A note written before the
// line existed gets it once, before its first section or record; a note that has it is returned as it is, so running this again changes
// nothing. The note's line endings and the rest of its text stay as they were.
public static partial class CodeRuleHeader
{
    public static string WithRule(string note, string scope)
    {
        if (note.Contains(CodeRuleRender.OneRuleOnePlaceMarker, StringComparison.Ordinal))
            return note;

        var eol = CodeRuleEdits.EolOf(note);
        var rule = CodeRuleRender.OneRuleOnePlace(scope);
        var first = CodeRuleLines.Scan(note).FirstOrDefault(line => !line.Fenced && AnyHeading().IsMatch(line.Text));

        if (first is null)
            return $"{note.TrimEnd()}{eol}{eol}{rule}{eol}";

        return $"{note[..first.Start].TrimEnd()}{eol}{eol}{rule}{eol}{eol}{note[first.Start..]}";
    }

    [GeneratedRegex(@"^##+ \S")]
    private static partial Regex AnyHeading();
}
