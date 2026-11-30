using PowerLoom.Features.Updates.Models;
using PowerLoom.Infrastructure.AgentConfig.Models;

namespace PowerLoom.Features.Updates;

// What the agent configuration says a start replaced, as the items the user is told about. Only the prompt and the
// framework keep the old text (the prompt history); the other code-owned fields are replaced without a copy.
public static class ReplacedAgentEdits
{
    public const string FrameworkLabel = "the agent framework";
    public const string FrameworkHref = "/settings";

    private const string PromptField = "prompt";
    private const string PromptKept = "saved in history";
    private const string NotKept = "not kept";

    private static readonly Dictionary<string, string> FieldNames = new()
    {
        ["label"] = "name",
        ["description"] = "description",
        ["skills"] = "skills",
        ["canAssign"] = "task types it assigns",
        ["handles"] = "task types it handles",
        ["waitFor"] = "waits for",
    };

    public static IEnumerable<ReplacedEdit> Of(IEnumerable<AgentReplacement> replacements)
    {
        return replacements.SelectMany(Of);
    }

    public static IEnumerable<ReplacedEdit> Framework(DateTime? replacedAt)
    {
        if (replacedAt is not null)
            yield return new ReplacedEdit(FrameworkLabel, PromptKept, FrameworkHref, replacedAt.Value);
    }

    private static IEnumerable<ReplacedEdit> Of(AgentReplacement replacement)
    {
        var href = $"/agents/{Uri.EscapeDataString(replacement.Id)}/config";
        var name = string.IsNullOrWhiteSpace(replacement.Label) ? replacement.Id : replacement.Label;

        if (replacement.Edited.Contains(PromptField))
            yield return new ReplacedEdit($"{name} prompt", PromptKept, href, replacement.At);

        var others = replacement.Edited.Where(field => field != PromptField).Select(FieldName).ToList();

        if (others.Count > 0)
            yield return new ReplacedEdit($"{name} ({string.Join(", ", others)})", NotKept, href, replacement.At);
    }

    private static string FieldName(string field) => FieldNames.GetValueOrDefault(field, field);
}
