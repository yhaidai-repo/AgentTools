using PowerLoom.Features.Docs.CodeRules;
using PowerLoom.Features.Docs.TestCases.Models;
using System.Text.RegularExpressions;

namespace PowerLoom.Features.Docs.TestCases;

// The records of a test cases note: `### CASE-nnn <title>` headings, each with a status line (`> **Active** · agent · Created: …`), one line
// per field, a numbered `- Steps:` list, a `- Last result:` line and the run's identity marker. A record runs to the next heading; a heading
// inside a fenced code block is no heading. A status other than Draft or Active, or `[RESOLVED]` in the heading, reads as Retired.
public static partial class TestCaseParser
{
    public static IReadOnlyList<TestCaseRecord> Parse(string note)
    {
        var lines = CodeRuleLines.Scan(note).Where(line => !line.Fenced).ToList();
        var boundaries = lines.Where(line => AnyHeading().IsMatch(line.Text)).Select(line => line.Start).ToList();

        return lines
            .Select(line => (line.Start, Heading: Heading().Match(line.Text)))
            .Where(candidate => candidate.Heading.Success)
            .Select(candidate => RecordOf(candidate.Heading, note[candidate.Start..EndOf(boundaries, candidate.Start, note.Length)].Trim()))
            .ToList();
    }

    public static int NumberOf(string id) => int.Parse(id[(id.IndexOf('-') + 1)..]);

    private static int EndOf(List<int> boundaries, int start, int noteLength) => boundaries.FirstOrDefault(boundary => boundary > start, noteLength);

    private static TestCaseRecord RecordOf(Match heading, string text)
    {
        var status = StatusLine().Match(text);
        var word = heading.Groups[1].Success ? TestCaseStatus.Retired : StatusOf(status);
        var origin = status.Success ? status.Groups[2].Value : "hand";
        var marker = Marker().Match(text);
        var fields = FieldsOf(text);
        var data = fields.GetValueOrDefault("Data", "");
        var content = new TestCaseText(heading.Groups[4].Value.Trim(), fields.GetValueOrDefault("Criterion", ""), fields.GetValueOrDefault("Source", ""), data.Length == 0 ? TestCaseRender.None : data, Steps(text), fields.GetValueOrDefault("Expected", ""));

        return new TestCaseRecord(heading.Groups[2].Value, word, origin, content, fields.GetValueOrDefault("Last result", ""), marker.Success ? marker.Groups[1].Value : null, text);
    }

    private static string StatusOf(Match status)
    {
        if (!status.Success || status.Groups[1].Value.Equals(TestCaseStatus.Active, StringComparison.OrdinalIgnoreCase))
        {
            return TestCaseStatus.Active;
        }

        return status.Groups[1].Value.Equals(TestCaseStatus.Draft, StringComparison.OrdinalIgnoreCase) ? TestCaseStatus.Draft : TestCaseStatus.Retired;
    }

    // The first line of each field label, as a person may have left a second one.
    private static Dictionary<string, string> FieldsOf(string text)
    {
        return FieldLine().Matches(text).GroupBy(line => line.Groups[1].Value).ToDictionary(group => group.Key, group => group.First().Groups[2].Value.Trim());
    }

    private static List<string> Steps(string text)
    {
        var block = StepsBlock().Match(text);

        return block.Success ? StepLine().Matches(block.Value).Select(step => step.Groups[1].Value.Trim()).ToList() : [];
    }

    [GeneratedRegex(@"^### (\[RESOLVED\] )?(CASE-(\d+))\b[ \t]*(.*)$")]
    private static partial Regex Heading();

    [GeneratedRegex(@"^#{1,3} \S")]
    private static partial Regex AnyHeading();

    [GeneratedRegex(@"^> \*\*(\w+)\*\* · (agent|hand|ado)", RegexOptions.Multiline)]
    private static partial Regex StatusLine();

    [GeneratedRegex(@"^- (Criterion|Source|Data|Expected|Last result):[ \t]*([^\r\n]*)", RegexOptions.Multiline)]
    private static partial Regex FieldLine();

    [GeneratedRegex(@"<!-- powerloom-case:([0-9a-f]{12}) -->")]
    private static partial Regex Marker();

    [GeneratedRegex(@"^- Steps:[^\r\n]*(?:\r?\n[ \t]+\d+\.[^\r\n]*)*", RegexOptions.Multiline)]
    private static partial Regex StepsBlock();

    [GeneratedRegex(@"^[ \t]+\d+\.[ \t]*([^\r\n]*)", RegexOptions.Multiline)]
    private static partial Regex StepLine();
}
