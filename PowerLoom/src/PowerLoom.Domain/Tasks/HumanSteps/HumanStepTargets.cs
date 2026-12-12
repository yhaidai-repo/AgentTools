using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Forms;

namespace PowerLoom.Domain.Tasks.HumanSteps;

// A step of a person's task that changes PowerLoom (source "powerloom") carries its change as a `target` in `data.steps`; the apps show the
// control for it. The backend knows the settings and the fields each needs, not the controls; it refuses a target a person could not act on,
// and the Coordinator may not close the task as done in a person's place. Mirror of packages/core/src/stepTargets/stepTargetInput.ts.
public static class HumanStepTargets
{
    public const string PowerLoomSource = "powerloom";

    private const string SourceKey = "source";
    private const string TargetKey = "target";
    private const string SettingKey = "setting";

    private static readonly string[] Pages = ["agent-config", "pbi-repos", "pbi-skills", "pbi-branch", "vault-repos", "config-agents", "config-ai", "config-data", "config-integrations", "config-sync"];

    public static Problem? ProblemOf(JsonElement data)
    {
        var problems = StepsOf(data).Select((step, index) => StepProblem(step, index + 1)).OfType<string>().ToList();

        return problems.Count == 0 ? null : Problem.Invalid(string.Join(" ", problems));
    }

    public static bool HasTarget(string? data)
    {
        if (data is null)
            return false;

        using var document = JsonDocument.Parse(data);

        return StepsOf(document.RootElement).Any(step => TargetOf(step) is not null);
    }

    private static IEnumerable<JsonElement> StepsOf(JsonElement data)
    {
        if (data.ValueKind != JsonValueKind.Object || !data.TryGetProperty(AnswerForms.StepsKey, out var steps) || steps.ValueKind != JsonValueKind.Array)
            return [];

        return steps.EnumerateArray().Where(step => step.ValueKind == JsonValueKind.Object);
    }

    private static string? StepProblem(JsonElement step, int number)
    {
        var target = TargetOf(step);
        var isPowerLoom = StringOf(step, SourceKey) == PowerLoomSource;

        if (isPowerLoom && target is null)
            return $"Step {number}: source powerloom needs a target.";

        if (!isPowerLoom && target is not null)
            return $"Step {number}: a target needs source powerloom.";

        var problem = target is null ? null : TargetProblem(target.Value);

        return problem is null ? null : $"Step {number}: {problem}";
    }

    private static JsonElement? TargetOf(JsonElement step) =>
        step.TryGetProperty(TargetKey, out var target) && target.ValueKind != JsonValueKind.Null ? target : null;

    private static string? TargetProblem(JsonElement target)
    {
        if (target.ValueKind != JsonValueKind.Object)
            return "the target is an object with a setting.";

        var setting = StringOf(target, SettingKey);

        return setting switch
        {
            "pbi.repos" => AdoIdProblem(target) ?? NamesProblem(target, "add") ?? NamesProblem(target, "remove") ?? NothingToChangeProblem(target),
            "pbi.skills" => AdoIdProblem(target) ?? SkillsProblem(target) ?? NamesProblem(target, "remove") ?? NothingToChangeProblem(target),
            "pbi.branch" => AdoIdProblem(target) ?? TextProblem(target, "branch") ?? OptionalTextProblem(target, "base"),
            "agent.option" => TextProblem(target, "agentId") ?? TextProblem(target, "key") ?? NumberProblem(target, "value"),
            "agent.budget" => TextProblem(target, "agentId") ?? DollarsProblem(target, "perRunUsd") ?? DollarsProblem(target, "dailyUsd") ?? NoBudgetProblem(target),
            "page" => PageProblem(target),
            _ => $"the target's setting \"{setting}\" is unknown.",
        };
    }

    private static string? PageProblem(JsonElement target)
    {
        var page = StringOf(target, "page");

        if (!Pages.Contains(page))
            return $"the page \"{page}\" is unknown.";

        if (page == "agent-config")
            return TextProblem(target, "agentId");

        return page.StartsWith("pbi-", StringComparison.Ordinal) ? AdoIdProblem(target) : null;
    }

    private static string? AdoIdProblem(JsonElement target) =>
        target.TryGetProperty("adoId", out var id) && id.ValueKind == JsonValueKind.Number && id.TryGetInt32(out var value) && value > 0 ? null : "the target needs adoId, a positive number.";

    private static string? TextProblem(JsonElement target, string name) =>
        string.IsNullOrWhiteSpace(StringOf(target, name)) ? $"the target needs {name}." : null;

    private static string? OptionalTextProblem(JsonElement target, string name) =>
        !target.TryGetProperty(name, out var value) || value.ValueKind is JsonValueKind.Null or JsonValueKind.String ? null : $"{name} is text or null.";

    private static string? NumberProblem(JsonElement target, string name) =>
        target.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number ? null : $"the target needs {name}, a number.";

    private static string? DollarsProblem(JsonElement target, string name)
    {
        if (!target.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null)
            return null;

        return value.ValueKind == JsonValueKind.Number && value.GetDouble() >= 0 ? null : $"{name} is dollars, 0 or more, or null.";
    }

    private static string? NoBudgetProblem(JsonElement target) =>
        IsNull(target, "perRunUsd") && IsNull(target, "dailyUsd") ? "agent.budget needs perRunUsd or dailyUsd." : null;

    private static bool IsNull(JsonElement target, string name) => !target.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null;

    private static string? NamesProblem(JsonElement target, string name)
    {
        var names = ListOf(target, name);

        return names is not null && names.All(entry => entry.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(entry.GetString())) ? null : $"{name} is a list of names.";
    }

    private static string? SkillsProblem(JsonElement target)
    {
        var skills = ListOf(target, "add");

        return skills is not null && skills.All(skill => skill.ValueKind == JsonValueKind.Object && !string.IsNullOrWhiteSpace(StringOf(skill, "name")) && !string.IsNullOrWhiteSpace(StringOf(skill, "reason"))) ? null : "add is a list of skills, each with a name and a reason.";
    }

    private static string? NothingToChangeProblem(JsonElement target) =>
        ListOf(target, "add")!.Count + ListOf(target, "remove")!.Count == 0 ? $"{StringOf(target, SettingKey)} needs something to add or remove." : null;

    // A missing or null list is empty; a value that is no list is null.
    private static List<JsonElement>? ListOf(JsonElement target, string name)
    {
        if (!target.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null)
            return [];

        return value.ValueKind == JsonValueKind.Array ? value.EnumerateArray().ToList() : null;
    }

    private static string StringOf(JsonElement parent, string name) =>
        parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() ?? "" : "";
}
