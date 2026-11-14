using System.Text;
using System.Text.RegularExpressions;

namespace PowerLoom.Features.Docs.CodeRules;

// A review rules note in the code rules format (user decision 2026-11-14): each `## RV-nnn` record becomes a `### RV-nnn` record under one
// `## General` section, ids and everything inside the records kept; the title and the tag name code rules. A note without records only gets
// its header renamed. Line endings and the rest of the text stay as they were.
public static partial class ReviewRulesNote
{
    public static string Migrate(string note)
    {
        var lines = CodeRuleLines.Scan(note);
        var first = lines.FirstOrDefault(line => !line.Fenced && OldRecordHeading().IsMatch(line.Text));
        var eol = note.Contains("\r\n") ? "\r\n" : "\n";
        var migrated = new StringBuilder();

        foreach (var line in lines)
        {
            var raw = note[line.Start..line.End];

            if (!line.Fenced && OldRecordHeading().IsMatch(line.Text))
                migrated.Append(line == first ? $"## {CodeRuleParser.General}{eol}{eol}" : "").Append('#').Append(raw);
            else
                migrated.Append(first is not null && line.Start > first.Start || line.Fenced ? raw : HeaderRenamed(raw));
        }

        return migrated.ToString();
    }

    private static string HeaderRenamed(string raw)
    {
        var renamed = OldTitleLine().Replace(raw, "$1Code rules");

        return OldTagsLine().Replace(renamed, tags => tags.Value.Replace("review-rules", "code-rules", StringComparison.Ordinal));
    }

    [GeneratedRegex(@"^## (?:\[RESOLVED\] )?RV-\d+\b")]
    private static partial Regex OldRecordHeading();

    [GeneratedRegex(@"^(title: |# )Review rules\b")]
    private static partial Regex OldTitleLine();

    [GeneratedRegex(@"^tags:.*\breview-rules\b")]
    private static partial Regex OldTagsLine();
}
