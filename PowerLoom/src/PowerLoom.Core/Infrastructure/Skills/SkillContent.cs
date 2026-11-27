using System.Text.RegularExpressions;

namespace PowerLoom.Infrastructure.Skills;

// What a SKILL.md must keep for agents to use it (the AgentRuntime module's skillFiles checks the same).
public static partial class SkillContent
{
    public const string FileName = "SKILL.md";

    // A skill name is a folder name; anything else (e.g. "../x") could leave the skill folders.
    public static bool IsSkillName(string name) => SkillName().IsMatch(name);

    // Agents see a skill by its frontmatter description, so it must stay. Returns why the text can't be used, or null.
    public static string? Problem(string content)
    {
        if (!content.StartsWith("---", StringComparison.Ordinal))
            return "SKILL.md must start with its frontmatter (---).";

        return Field(content, DescriptionField()) is null ? "The frontmatter needs a description: line; agents choose skills by it." : null;
    }

    // The frontmatter's name: line, for a SKILL.md uploaded without its folder.
    public static string? Name(string content) => Field(content, NameField());

    private static string? Field(string content, Regex field)
    {
        var frontmatter = Frontmatter().Match(content);

        if (!frontmatter.Success)
            return null;

        var match = field.Match(frontmatter.Groups[1].Value);

        return match.Success ? match.Groups[1].Value.Trim().Trim('"', '\'') : null;
    }

    [GeneratedRegex("^[a-z0-9][a-z0-9-]*$")]
    private static partial Regex SkillName();

    [GeneratedRegex(@"^---\r?\n([\s\S]*?)\r?\n---")]
    private static partial Regex Frontmatter();

    [GeneratedRegex(@"^description:\s*(.+)$", RegexOptions.Multiline)]
    private static partial Regex DescriptionField();

    [GeneratedRegex(@"^name:\s*(.+)$", RegexOptions.Multiline)]
    private static partial Regex NameField();
}
