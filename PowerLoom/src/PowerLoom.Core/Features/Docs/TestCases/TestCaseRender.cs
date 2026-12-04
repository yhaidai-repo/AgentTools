using PowerLoom.Features.Docs.CodeRules;
using PowerLoom.Features.Docs.TestCases.Models;

namespace PowerLoom.Features.Docs.TestCases;

// What a test cases note is made of: the header of a new feature note and a case record. Fields are one line each, `Steps` a numbered list,
// and the machine-owned lines (`Last result`, the run's identity marker) last.
public static class TestCaseRender
{
    public const string None = "none";

    public const string OneCaseOnePlaceMarker = "**One case, one place:**";

    public static string Header(string key, string feature, IReadOnlyList<string> featureNotes, string today)
    {
        var title = $"Test cases – {key} · {feature}";

        return string.Join("\n",
            "---",
            $"title: {title}",
            "type: register",
            "audience: [dev, agent]",
            "status: current",
            $"repo: {key}",
            $"feature: {feature}",
            $"feature_notes: [{string.Join(", ", featureNotes.Select(note => $"\"{note}\""))}]",
            $"last_verified: {today}",
            $"tags: [test-cases, {feature}]",
            "---",
            $"# {title}",
            "",
            $"The saved test cases of feature {feature} in {key}: Autotest plans and runs them, and a regression run replays the Active ones; the feature notes are their criteria.",
            "Edit a case's text as you like (a run that read an older text leaves your edit alone); retire one with `testSuite_retire` or `> **Retired**` as its status line. The `Last result` line and the `<!-- powerloom-case -->` marker are PowerLoom's.",
            $"{OneCaseOnePlaceMarker} a case lives in one feature of one repo; cite it as {key}/CASE-nnn, never copy it.");
    }

    public static string Record(string id, TestCaseText content, string status, string origin, string today, string? identity)
    {
        var lines = new List<string>
        {
            $"### {id} {content.Title}",
            $"> **{status}** · {origin} · Created: {today}",
            Fields(content),
            $"- Last result: {None}",
        };

        if (identity is not null)
        {
            lines.Add(Marker(identity));
        }

        return string.Join("\n", lines);
    }

    public static string Fields(TestCaseText content)
    {
        return string.Join("\n", $"- Criterion: {content.Criterion}", $"- Source: {content.Source}", $"- Data: {content.Data}", Steps(content.Steps), $"- Expected: {content.Expected}");
    }

    public static string Steps(IReadOnlyList<string> steps) => string.Join("\n", steps.Select((step, index) => $"  {index + 1}. {step}").Prepend("- Steps:"));

    public static string LastResult(TestCaseResultRequest result)
    {
        var run = result.RunId.StartsWith("RUN-", StringComparison.Ordinal) ? result.RunId : $"RUN-{result.RunId}";
        var bug = string.IsNullOrWhiteSpace(result.Bug) ? "" : $" · bug {OneLine(result.Bug)}";

        return $"- Last result: {result.Verdict} · {result.Date} · {OneLine(result.Build)} · {run}{bug}";
    }

    public static string Marker(string identity) => $"<!-- powerloom-case:{identity} -->";

    public static TestCaseText TextOf(TestCaseDraftRequest draft) => TextOf(draft.Title, draft.Criterion, draft.Source, draft.Data, draft.Steps, draft.Expected);

    // Each part on one line, and no data written as "none", as a note holds it.
    public static TestCaseText TextOf(string? title, string? criterion, string? source, string? data, IReadOnlyList<string>? steps, string? expected)
    {
        var dataLine = OneLine(data ?? "");

        return new TestCaseText(OneLine(title ?? ""), OneLine(criterion ?? ""), OneLine(source ?? ""), dataLine.Length == 0 ? None : dataLine, (steps ?? []).Select(step => OneLine(step ?? "")).ToList(), OneLine(expected ?? ""));
    }

    // Two texts are the same case text when every part reads the same once spacing is set aside.
    public static bool SameText(TestCaseText first, TestCaseText second) => $"{first.Title}\n{Fields(first)}" == $"{second.Title}\n{Fields(second)}";

    public static string OneLine(string text) => CodeRuleRender.OneLine(text);
}
