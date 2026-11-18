using System.Text.RegularExpressions;
using PowerLoom.Features.Docs.CodeRules.Models;

namespace PowerLoom.Features.Docs.CodeRules;

// The edits of one rule's record inside its note: its text is changed in place and everything else in the note, line endings included, stays
// as it was. The status line is where a rule's history is kept (`Updated: <date> (<reason>)`, `replaced by <id> (<date>)`).
public static partial class CodeRuleEdits
{
    public static string Update(string note, CodeRuleRecord record, UpdateCodeRuleRequest change, string today)
    {
        var eol = EolOf(note);
        var text = change.Rule is null ? record.Text : WithTitle(record.Text, CodeRuleRender.OneLine(change.Rule));

        text = change.AppliesTo is null ? text : WithBullet(text, "Applies to", CodeRuleRender.OneLine(change.AppliesTo), eol);
        text = change.Why is null ? text : WithBullet(text, "Why", CodeRuleRender.OneLine(change.Why), eol);
        text = change.Example is null ? text : WithExample(text, change.Example, eol);
        text = WithStatus(text, (word, rest) => $"> **{word}**{rest} · Updated: {today} ({CodeRuleRender.OneLine(change.ChangeReason)})", eol);

        return Replaced(note, record, text);
    }

    public static string Retire(string note, CodeRuleRecord record, string reason, string? replacedBy, string today)
    {
        var eol = EolOf(note);
        var outcome = replacedBy is null ? $"resolved ({today})" : $"replaced by {replacedBy} ({today})";
        var text = WithStatus(record.Text, (_, rest) => $"> **Retired**{rest} · {outcome}", eol);

        text = WithBullet(text, "Retired", CodeRuleRender.OneLine(reason), eol);
        text = replacedBy is null ? WithResolvedHeading(text) : text;

        return Replaced(note, record, text);
    }

    public static string EolOf(string note) => note.Contains("\r\n") ? "\r\n" : "\n";

    private static string Replaced(string note, CodeRuleRecord record, string text)
    {
        var start = note.IndexOf(record.Text, StringComparison.Ordinal);

        return $"{note[..start]}{text}{note[(start + record.Text.Length)..]}";
    }

    private static string WithTitle(string text, string title) => Heading().Replace(text, heading => $"{heading.Groups[1].Value} {title}", 1);

    private static string WithResolvedHeading(string text) => Heading().Replace(text, heading => heading.Value.Contains("[RESOLVED]") ? heading.Value : $"### [RESOLVED] {heading.Value[4..]}", 1);

    // The status line is changed by `change(word, rest)`; a record without one gets the changed default line under its heading.
    private static string WithStatus(string text, Func<string, string, string> change, string eol)
    {
        var status = StatusLine().Match(text);

        if (!status.Success)
            return AfterHeading(text, change("Active", ""), eol);

        return text.Remove(status.Index, status.Length).Insert(status.Index, change(status.Groups[1].Value, status.Groups[2].Value));
    }

    // A bullet (`- Why: …`) is replaced, or added under the status line when the record has none.
    private static string WithBullet(string text, string label, string value, string eol)
    {
        var bullet = new Regex($"^- {Regex.Escape(label)}:[^\\r\\n]*", RegexOptions.Multiline).Match(text);

        if (bullet.Success)
            return text.Remove(bullet.Index, bullet.Length).Insert(bullet.Index, $"- {label}: {value}");

        var status = StatusLine().Match(text);

        return status.Success ? text.Insert(status.Index + status.Length, $"{eol}- {label}: {value}") : AfterHeading(text, $"- {label}: {value}", eol);
    }

    // The example is the last block of a record; the publication marker after it stays last.
    private static string WithExample(string text, CodeRuleExampleRequest example, string eol)
    {
        var block = CodeRuleRender.Example(example).Replace("\n", eol);
        var span = ExampleSpan(text);

        if (span is { } existing)
            return $"{text[..existing.Start]}{block}{text[existing.End..]}";

        var marker = TrailingMarker().Match(text);
        var body = marker.Success ? text[..marker.Index] : text;

        return $"{body.TrimEnd()}{eol}{eol}{block}{(marker.Success ? marker.Value : "")}";
    }

    // The example block: the `**Example**` line and the Do / Don't labels with their fenced code, nothing after them; whatever else a person
    // wrote in the record (prose, a sub-heading, a rule line) is not part of it.
    private static (int Start, int End)? ExampleSpan(string text)
    {
        var lines = CodeRuleLines.Scan(text);
        var first = lines.ToList().FindIndex(line => !line.Fenced && ExampleStart().IsMatch(line.Text));

        if (first < 0)
            return null;

        var last = first;

        while (NextLabelledBlockEnd(lines, last) is { } end)
            last = end;

        return (lines[first].Start, lines[last].Start + lines[last].Text.Length);
    }

    // The index of the last line of the Do: / Don't: block that follows line `after` (blank lines between are allowed), or null. Scan marks every line from an
    // opening fence to its closing one as fenced, so the block ends with the last line of that run.
    private static int? NextLabelledBlockEnd(IReadOnlyList<CodeRuleLine> lines, int after)
    {
        var label = NextNonBlank(lines, after + 1);

        if (label >= lines.Count || lines[label].Fenced || !ExampleLabel().IsMatch(lines[label].Text))
            return null;

        var open = NextNonBlank(lines, label + 1);

        if (open >= lines.Count || !lines[open].Fenced)
            return null;

        var close = open;

        while (close + 1 < lines.Count && lines[close + 1].Fenced)
            close++;

        return close;
    }

    private static int NextNonBlank(IReadOnlyList<CodeRuleLine> lines, int from)
    {
        var index = from;

        while (index < lines.Count && !lines[index].Fenced && lines[index].Text.Trim().Length == 0)
            index++;

        return index;
    }

    private static string AfterHeading(string text, string line, string eol)
    {
        var heading = FirstLine().Match(text);

        return text.Insert(heading.Length, $"{eol}{line}");
    }

    [GeneratedRegex(@"^(### (?:\[RESOLVED\] )?(?:RV|GR)-\d+)[ \t]*[^\r\n]*")]
    private static partial Regex Heading();

    [GeneratedRegex(@"^> \*\*(\w+)\*\*([^\r\n]*)", RegexOptions.Multiline)]
    private static partial Regex StatusLine();

    [GeneratedRegex(@"^\*\*Example\*\*\s*$")]
    private static partial Regex ExampleStart();

    [GeneratedRegex(@"^(Do|Don't):\s*$")]
    private static partial Regex ExampleLabel();

    [GeneratedRegex(@"\r?\n<!-- powerloom-rule:[^\r\n]* -->\s*$")]
    private static partial Regex TrailingMarker();

    [GeneratedRegex(@"^[^\r\n]*")]
    private static partial Regex FirstLine();
}
