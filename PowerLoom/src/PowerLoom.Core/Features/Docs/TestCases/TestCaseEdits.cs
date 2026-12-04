using PowerLoom.Features.Docs.CodeRules;
using PowerLoom.Features.Docs.TestCases.Models;
using System.Text.RegularExpressions;

namespace PowerLoom.Features.Docs.TestCases;

// The edits of one case's record: only the lines a change names are rewritten, so whatever else a person wrote in the record stays, and the
// note's line endings are kept. The status line holds the case's history (`Updated: <date> (<reason>)`, `replaced by CASE-nnn (<date>)`).
public static partial class TestCaseEdits
{
    public static string WithContent(string text, TestCaseText content, string eol)
    {
        var edited = Heading().Replace(text, heading => $"{heading.Groups[1].Value} {content.Title}", 1);

        edited = WithField(edited, "Criterion", content.Criterion, eol);
        edited = WithField(edited, "Source", content.Source, eol);
        edited = WithField(edited, "Data", content.Data, eol);
        edited = WithSteps(edited, content.Steps, eol);

        return WithField(edited, "Expected", content.Expected, eol);
    }

    public static string WithStatusWord(string text, string status, string eol)
    {
        var withStatus = WithStatusLine(text, eol);
        var word = StatusLine().Match(withStatus).Groups[1];

        return withStatus.Remove(word.Index, word.Length).Insert(word.Index, status);
    }

    // The latest change replaces an earlier `Updated:` note, so the status line stays one line long.
    public static string WithUpdated(string text, string today, string reason, string eol)
    {
        var withStatus = WithStatusLine(text, eol);
        var line = StatusLine().Match(withStatus);
        var updated = $"{UpdatedPart().Replace(line.Value, "")} · Updated: {today} ({TestCaseRender.OneLine(reason)})";

        return withStatus.Remove(line.Index, line.Length).Insert(line.Index, updated);
    }

    public static string Retired(string text, string reason, string? replacedBy, string today, string eol)
    {
        var withStatus = WithStatusWord(text, TestCaseStatus.Retired, eol);
        var line = StatusLine().Match(withStatus);
        var outcome = replacedBy is null ? $"retired ({today})" : $"replaced by {replacedBy} ({today})";

        return withStatus.Insert(line.Index + line.Length, $" · {outcome}{eol}- Retired: {TestCaseRender.OneLine(reason)}");
    }

    // The `Last result` line is PowerLoom's: replaced whole, or added before the marker (or at the end) when the record has none.
    public static string WithLastResult(string text, string lastResultLine, string eol)
    {
        var line = FieldLine("Last result").Match(text);

        return line.Success ? text.Remove(line.Index, line.Length).Insert(line.Index, lastResultLine) : BeforeMachineLines(text, lastResultLine, eol);
    }

    public static string EolOf(string note) => CodeRuleEdits.EolOf(note);

    private static string WithField(string text, string label, string value, string eol)
    {
        var line = FieldLine(label).Match(text);

        return line.Success ? text.Remove(line.Index, line.Length).Insert(line.Index, $"- {label}: {value}") : BeforeMachineLines(text, $"- {label}: {value}", eol);
    }

    private static string WithSteps(string text, IReadOnlyList<string> steps, string eol)
    {
        var block = StepsBlock().Match(text);
        var rendered = TestCaseRender.Steps(steps).Replace("\n", eol);

        return block.Success ? text.Remove(block.Index, block.Length).Insert(block.Index, rendered) : BeforeMachineLines(text, rendered, eol);
    }

    // A line the record lacks goes before its `Last result` line, else before its marker, else at its end.
    private static string BeforeMachineLines(string text, string line, string eol)
    {
        var machine = FieldLine("Last result").Match(text) is { Success: true } lastResult ? lastResult : Marker().Match(text);

        return machine.Success ? text.Insert(machine.Index, $"{line}{eol}") : $"{text.TrimEnd()}{eol}{line}";
    }

    // A record without a status line gets the default one under its heading before its status changes.
    private static string WithStatusLine(string text, string eol)
    {
        if (StatusLine().IsMatch(text))
        {
            return text;
        }

        var heading = FirstLine().Match(text);

        return text.Insert(heading.Length, $"{eol}> **{TestCaseStatus.Active}** · hand");
    }

    private static Regex FieldLine(string label) => new($"^- {Regex.Escape(label)}:[^\\r\\n]*", RegexOptions.Multiline);

    [GeneratedRegex(@"^(### (?:\[RESOLVED\] )?CASE-\d+)[ \t]*[^\r\n]*")]
    private static partial Regex Heading();

    [GeneratedRegex(@"^> \*\*(\w+)\*\*[^\r\n]*", RegexOptions.Multiline)]
    private static partial Regex StatusLine();

    [GeneratedRegex(@" · Updated: [^\r\n]*$")]
    private static partial Regex UpdatedPart();

    [GeneratedRegex(@"^- Steps:[^\r\n]*(?:\r?\n[ \t]+\d+\.[^\r\n]*)*", RegexOptions.Multiline)]
    private static partial Regex StepsBlock();

    [GeneratedRegex(@"^<!-- powerloom-case:[0-9a-f]{12} -->", RegexOptions.Multiline)]
    private static partial Regex Marker();

    [GeneratedRegex(@"^[^\r\n]*")]
    private static partial Regex FirstLine();
}
