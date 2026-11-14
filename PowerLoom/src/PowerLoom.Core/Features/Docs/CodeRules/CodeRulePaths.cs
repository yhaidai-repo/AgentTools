using System.Text.RegularExpressions;

namespace PowerLoom.Features.Docs.CodeRules;

// Where a vault keeps its code rules: `code-rules/<repo>.md` for a repo's (`RV-nnn`) and `code-rules/global.md` for every repo of the
// vault (`GR-nnn`). A repo named like the global note keeps its own under another name.
public static partial class CodeRulePaths
{
    public const string Folder = "code-rules";
    public const string ReviewRulesFolder = "review-rules";

    private const string GlobalFile = "global";

    public static string Of(string scope, string? repo)
    {
        if (scope == CodeRuleRender.GlobalScope)
            return $"{Folder}/{GlobalFile}.md";

        var name = Unsafe().Replace(repo ?? "", "-");

        return $"{Folder}/{(name.Equals(GlobalFile, StringComparison.OrdinalIgnoreCase) ? $"repo-{name}" : name)}.md";
    }

    [GeneratedRegex("[^A-Za-z0-9._-]+")]
    private static partial Regex Unsafe();
}
