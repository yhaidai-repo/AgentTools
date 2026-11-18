using System.Text.RegularExpressions;
using PowerLoom.Features.Docs.CodeRules.Models;

namespace PowerLoom.Features.Docs.CodeRules;

// A code rules note with what a review's drafts add, each in turn (all of one scope, so for one note): a draft that is the same rule as an
// active one (the same instruction and applies-to once case, punctuation and spacing are set aside, the drafts before it included) adds
// its source to that rule; any other gets the next free id (never reused) and goes at the end of its category's section, in a new section
// when the note has none. A missing note starts from its header. Code decides the match, so one lesson taken from several threads stays one
// rule. A draft already published (its identity marker is in a rule) keeps that rule's id, so a retried publication adds nothing. What is
// added uses the note's own line endings.
public static partial class CodeRuleNotes
{
    private static readonly Dictionary<string, string> IdPrefixes = new() { [CodeRuleRender.RepoScope] = "RV", [CodeRuleRender.GlobalScope] = "GR" };

    public static AppendedNote Append(string? note, string scope, string subject, IReadOnlyList<CodeRuleDraftRequest> drafts, string today)
    {
        var text = (note ?? CodeRuleRender.Header(scope, subject, today)).TrimEnd();
        var eol = text.Contains("\r\n") ? "\r\n" : "\n";
        var ids = new List<string>();

        foreach (var draft in drafts)
        {
            var added = AddRule(text, scope, draft, today, eol);

            text = added.Text;
            ids.Add(added.Id);
        }

        return new AppendedNote($"{text}{eol}", ids);
    }

    public static string KeyOf(string title, string appliesTo) => $"{Normalised(title)}|{Normalised(appliesTo)}";

    // The active rule that is the same as this instruction and applies-to, if any.
    public static CodeRuleRecord? ActiveSame(IReadOnlyList<CodeRuleRecord> rules, string title, string appliesTo)
    {
        var key = KeyOf(CodeRuleRender.OneLine(title), CodeRuleRender.OneLine(appliesTo));

        return rules.FirstOrDefault(rule => rule.Active && KeyOf(rule.Title, rule.AppliesTo) == key);
    }

    private static AddedCodeRule AddRule(string text, string scope, CodeRuleDraftRequest draft, string today, string eol)
    {
        var marker = string.IsNullOrEmpty(draft.Identity) ? "" : $"<!-- powerloom-rule:{draft.Identity} -->";
        var rules = CodeRuleParser.Parse(text);
        var published = marker.Length > 0 ? rules.FirstOrDefault(rule => rule.Text.Contains(marker, StringComparison.Ordinal)) : null;

        if (published is not null)
            return new AddedCodeRule(text, published.Id);

        var same = ActiveSame(rules, draft.Rule, draft.AppliesTo);

        return same is not null ? new AddedCodeRule(WithSource(text, same, draft.Source, marker, eol), same.Id) : WithNewRule(text, scope, rules, draft, today, marker, eol);
    }

    private static AddedCodeRule WithNewRule(string text, string scope, IReadOnlyList<CodeRuleRecord> rules, CodeRuleDraftRequest draft, string today, string marker, string eol)
    {
        var id = $"{IdPrefixes[scope]}-{rules.Select(rule => CodeRuleParser.NumberOf(rule.Id)).DefaultIfEmpty(0).Max() + 1:000}";
        var record = (CodeRuleRender.Rule(id, draft, today) + (marker.Length > 0 ? $"\n{marker}" : "")).Replace("\n", eol);

        return new AddedCodeRule(InCategory(text, draft, record, eol), id);
    }

    // At the end of the category's section, or in a section of its own at the end of the note.
    private static string InCategory(string text, CodeRuleDraftRequest draft, string record, string eol)
    {
        var section = CodeRuleLines.Sections(text).FirstOrDefault(candidate => candidate.Category.Equals(draft.Category.Trim(), StringComparison.OrdinalIgnoreCase));

        if (section is null)
            return $"{text}{eol}{eol}{CodeRuleRender.Section(draft).Replace("\n", eol)}{eol}{eol}{record}";

        var rest = text[section.End..];

        return $"{text[..section.Start]}{text[section.Start..section.End].TrimEnd()}{eol}{eol}{record}{(rest.Length > 0 ? $"{eol}{eol}{rest}" : "")}";
    }

    private static string WithSource(string text, CodeRuleRecord rule, string source, string marker, string eol)
    {
        var start = text.IndexOf(rule.Text, StringComparison.Ordinal);
        var updated = $"{SourceAdded(rule.Text, CodeRuleRender.OneLine(source), eol)}{(marker.Length > 0 ? $"{eol}{marker}" : "")}";

        return $"{text[..start]}{updated}{text[(start + rule.Text.Length)..]}";
    }

    // Each thread is listed once, whichever run met it; a source may itself list several (a promotion's merged ones).
    private static string SourceAdded(string ruleText, string source, string eol)
    {
        var line = SourceLine().Match(ruleText);

        if (!line.Success)
            return $"{ruleText}{eol}- Source: {source}";

        var listed = ListedSources(line.Groups[1].Value).ToList();
        var added = source.Split(';').Select(part => part.Trim()).Where(part => part.Length > 0 && !listed.Contains(RunSuffix().Replace(part, ""))).ToList();

        if (added.Count == 0)
            return ruleText;

        return ruleText.Remove(line.Index, line.Length).Insert(line.Index, $"{line.Value.TrimEnd('\r')}; {string.Join("; ", added)}{(line.Value.EndsWith('\r') ? "\r" : "")}");
    }

    private static IEnumerable<string> ListedSources(string sourceLine) => sourceLine.Split(';').Select(source => RunSuffix().Replace(source.Trim(), ""));

    private static string Normalised(string text) => NonWords().Replace(text.ToLowerInvariant(), " ").Trim();

    [GeneratedRegex(@"^- Source:[ \t]*(.*)$", RegexOptions.Multiline)]
    private static partial Regex SourceLine();

    [GeneratedRegex(@" \(RUN-\d+\)$")]
    private static partial Regex RunSuffix();

    [GeneratedRegex(@"[^\p{L}\p{N}]+")]
    private static partial Regex NonWords();
}
