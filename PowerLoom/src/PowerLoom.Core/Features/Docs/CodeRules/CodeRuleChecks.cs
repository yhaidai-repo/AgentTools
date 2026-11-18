using System.Text.RegularExpressions;
using PowerLoom.Features.Docs.CodeRules.Models;

namespace PowerLoom.Features.Docs.CodeRules;

// What a request to change a code rules note must satisfy; each check answers the problem to report, or null.
public static partial class CodeRuleChecks
{
    public const int MaxRules = 50;

    private const int CategoryMax = 80;

    private static readonly string[] Kinds = ["decision", "lesson"];

    public static string? DraftProblem(CodeRuleDraftRequest draft)
    {
        if (!Kinds.Contains(draft.Kind))
            return "a rule's kind is decision or lesson.";

        if (new[] { draft.Rule, draft.AppliesTo, draft.Reason, draft.Category, draft.Source }.Any(string.IsNullOrWhiteSpace))
            return "a rule needs its instruction, where it applies, why, its category and its source.";

        return CategoryProblem(draft.Category) ?? ExampleProblem(draft.Example);
    }

    public static string? CategoryProblem(string category)
    {
        return category.Trim().Length > CategoryMax || category.Contains('\n') ? $"a category is one line of at most {CategoryMax} characters." : null;
    }

    public static string? ExampleProblem(CodeRuleExampleRequest? example)
    {
        if (example is null)
            return null;

        if (string.IsNullOrWhiteSpace(example.Do) || string.IsNullOrWhiteSpace(example.Language))
            return "an example needs its language and the Do code.";

        return Language().IsMatch(example.Language) ? null : "an example's language is letters, digits and _ + . # - only (the code fence's tag).";
    }

    // A repo's rule is named by its repo; a global one has none.
    public static string? RuleIdProblem(string id, string? repo)
    {
        if (!IsRuleId(id))
            return $"{id} isn't a rule id (RV-nnn or GR-nnn).";

        if (id.StartsWith("RV-") && RepoProblem(repo) is { } repoProblem)
            return repoProblem;

        return id.StartsWith("GR-") && !string.IsNullOrWhiteSpace(repo) ? "a global rule has no repo." : null;
    }

    // The repo's name goes into a new note's title, so it is a plain name.
    public static string? RepoProblem(string? repo)
    {
        if (string.IsNullOrWhiteSpace(repo))
            return "a repo rule names its repo.";

        return RepoName().IsMatch(repo) ? null : "a repo name is letters, digits, spaces and . _ - only.";
    }

    public static bool IsRuleId(string id) => RuleId().IsMatch(id);

    public static string ScopeOf(string id) => id.StartsWith("GR-") ? CodeRuleRender.GlobalScope : CodeRuleRender.RepoScope;

    [GeneratedRegex(@"^[A-Za-z0-9_+.#-]+\z")]
    private static partial Regex Language();

    [GeneratedRegex(@"^[A-Za-z0-9._ -]+\z")]
    private static partial Regex RepoName();

    [GeneratedRegex(@"^(RV|GR)-\d+\z")]
    private static partial Regex RuleId();
}
