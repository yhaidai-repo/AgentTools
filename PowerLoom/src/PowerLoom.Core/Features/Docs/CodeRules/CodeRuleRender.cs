using System.Text.RegularExpressions;
using PowerLoom.Features.Docs.CodeRules.Models;

namespace PowerLoom.Features.Docs.CodeRules;

// What a code rules note is made of when a rule is added: the header of a new note, a category section, a rule record with its example.
public static partial class CodeRuleRender
{
    public const string RepoScope = "repo";
    public const string GlobalScope = "global";

    public const string OneRuleOnePlaceMarker = "**One rule, one place:**";
    public const string ReportPointerMarker = "**Check reports:**";
    public const string ReportTemplateName = "_report-template";

    // Where a report that checks code against these rules finds its format; PowerLoom installs and refreshes that note in every vault.
    public static readonly string ReportPointer = $"{ReportPointerMarker} write one in the format of [[{ReportTemplateName}]]: what was checked, a summary table, findings by rule with the rule's title, and the exceptions, false alarms and decisions apart.";

    private const int MinFence = 3;

    public static string Header(string scope, string subject, string today)
    {
        var title = scope == GlobalScope ? "Code rules – every repo" : $"Code rules – {subject}";
        var reach = scope == GlobalScope ? "every repo of this vault" : subject;

        return string.Join("\n",
            "---",
            $"title: {title}",
            "type: register",
            "audience: [dev, agent]",
            "status: current",
            $"last_verified: {today}",
            "tags: [code-rules, code-review]",
            "---",
            $"# {title}",
            "",
            $"What every review, plan and implementation for {reach} follows, by category. The review agent adds a **decision** when you decline a fix and it accepts your reason, and a **lesson** when another reviewer caught something it missed; the same rule learned again gets the new thread in its Source.",
            "Edit a rule here as you like; retire one with `[RESOLVED]` in its heading or `> **Retired**` as its status line.",
            OneRuleOnePlace(scope),
            ReportPointer);
    }

    // A global rule is never repeated in a repo's note; this line tells every writer so, in both kinds of note.
    public static string OneRuleOnePlace(string scope)
    {
        return scope == GlobalScope
            ? $"{OneRuleOnePlaceMarker} a rule that holds for every repo of this vault goes here, and no repo's note repeats it."
            : $"{OneRuleOnePlaceMarker} a rule that holds for every repo of this vault belongs in `code-rules/global.md`. Read the global rules before adding one here, and never repeat a global rule in this note.";
    }

    public static string Section(CodeRuleDraftRequest draft)
    {
        var reason = string.IsNullOrWhiteSpace(draft.CategoryReason) ? "" : $"\n\nNew category: {OneLine(draft.CategoryReason)}";

        return $"## {OneLine(draft.Category)}{reason}";
    }

    public static string Rule(string id, CodeRuleDraftRequest draft, string today)
    {
        var lines = new List<string>
        {
            $"### {id} {OneLine(draft.Rule)}",
            $"> **Active** · {draft.Kind} · Created: {today}",
            $"- Applies to: {OneLine(draft.AppliesTo)}",
            $"- Why: {OneLine(draft.Reason)}",
            $"- Source: {OneLine(draft.Source)}",
        };

        if (!string.IsNullOrWhiteSpace(draft.SourceText))
            lines.Add($"- Quote: {OneLine(draft.SourceText)}");

        var record = string.Join("\n", lines);

        return draft.Example is null ? record : $"{record}\n\n{Example(draft.Example)}";
    }

    public static string OneLine(string text) => NewLines().Replace(text.Trim(), " ");

    public static string Example(CodeRuleExampleRequest example)
    {
        var blocks = new List<string> { "**Example**", Block("Do", example.Language, example.Do) };

        if (!string.IsNullOrWhiteSpace(example.Dont))
            blocks.Add(Block("Don't", example.Language, example.Dont));

        return string.Join("\n\n", blocks);
    }

    private static string Block(string label, string language, string code)
    {
        var fence = FenceFor(code);

        return string.Join("\n", $"{label}:", "", $"{fence}{language.Trim()}", code.TrimEnd(), fence);
    }

    // A fence longer than any run of backticks in the code, so the code can't end the block early.
    private static string FenceFor(string code)
    {
        var longest = Backticks().Matches(code).Select(run => run.Length).DefaultIfEmpty(0).Max();

        return new string('`', Math.Max(MinFence, longest + 1));
    }

    [GeneratedRegex(@"\s*\n\s*")]
    private static partial Regex NewLines();

    [GeneratedRegex("`+")]
    private static partial Regex Backticks();
}
