using System.Text.RegularExpressions;
using PowerLoom.Features.Docs.CodeRules.Models;

namespace PowerLoom.Features.Docs.CodeRules;

// The records of a code rules note: `## <Category>` sections with `### <ID> <instruction>` records (`RV-nnn` in a repo's note, `GR-nnn` in
// the global one) under them, each with a status line (`> **Active** · decision|lesson · Created: …`) and an `- Applies to:` line. A rule is
// retired by `[RESOLVED]` in its heading or a status other than Active.
public static partial class CodeRuleParser
{
    public const string General = "General";

    public static IReadOnlyList<CodeRuleRecord> Parse(string note)
    {
        var lines = CodeRuleLines.Scan(note).Where(line => !line.Fenced).ToList();
        var boundaries = lines.Where(line => AnyHeading().IsMatch(line.Text)).Select(line => line.Start).ToList();
        var records = new List<CodeRuleRecord>();
        var category = General;

        foreach (var line in lines)
        {
            category = SectionHeading().Match(line.Text) is { Success: true } section ? section.Groups[1].Value : category;

            if (RecordHeading().Match(line.Text) is { Success: true } heading)
                records.Add(RecordOf(heading, category, note.Substring(line.Start, EndOf(boundaries, line.Start, note.Length) - line.Start).Trim()));
        }

        return records;
    }

    public static int NumberOf(string id) => int.Parse(id[(id.IndexOf('-') + 1)..]);

    private static int EndOf(List<int> boundaries, int start, int noteLength) => boundaries.FirstOrDefault(boundary => boundary > start, noteLength);

    private static CodeRuleRecord RecordOf(Match heading, string category, string text)
    {
        var status = StatusLine().Match(text);
        var appliesTo = AppliesToLine().Match(text);
        var isActive = !heading.Groups[1].Success && (!status.Success || status.Groups[1].Value.Equals("active", StringComparison.OrdinalIgnoreCase));

        return new CodeRuleRecord(heading.Groups[2].Value, heading.Groups[5].Value.Trim(), category, appliesTo.Success ? appliesTo.Groups[1].Value.Trim() : "", isActive, text);
    }

    [GeneratedRegex(@"^### (\[RESOLVED\] )?((RV|GR)-(\d+))\b[ \t]*(.*)$")]
    private static partial Regex RecordHeading();

    [GeneratedRegex(@"^## (.+?)\s*$")]
    private static partial Regex SectionHeading();

    [GeneratedRegex(@"^###? \S")]
    private static partial Regex AnyHeading();

    [GeneratedRegex(@"^> \*\*(\w+)\*\*", RegexOptions.Multiline)]
    private static partial Regex StatusLine();

    [GeneratedRegex(@"^- Applies to:[ \t]*(.*)$", RegexOptions.Multiline)]
    private static partial Regex AppliesToLine();
}
