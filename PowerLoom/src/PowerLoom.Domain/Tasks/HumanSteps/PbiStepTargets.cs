using System.Text.Json.Nodes;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.HumanSteps.Models;

namespace PowerLoom.Domain.Tasks.HumanSteps;

// The steps of a human task read as the PBI settings they ask for: one entry per step, null for a step that is not a pbi.repos, pbi.skills or
// pbi.branch target. HumanStepTargets checks the shape when a task is made; this reads what it let through.
public static class PbiStepTargets
{
    public const string Repos = "pbi.repos";
    public const string Skills = "pbi.skills";
    public const string Branch = "pbi.branch";

    private const string TargetKey = "target";

    public static List<PbiStepTarget?> ReadAll(string? data)
    {
        var root = string.IsNullOrWhiteSpace(data) ? null : JsonNode.Parse(data) as JsonObject;

        return (root?[AnswerForms.StepsKey] as JsonArray ?? []).Select(TargetOf).ToList();
    }

    private static PbiStepTarget? TargetOf(JsonNode? step)
    {
        var target = (step as JsonObject)?[TargetKey] as JsonObject;
        var setting = TextOf(target?["setting"]);

        if (target is null || !TryAdoIdOf(target, out var adoId))
            return null;

        return setting switch
        {
            Repos => new PbiStepTarget(setting, adoId, NamesOf(target["add"]), NamesOf(target["remove"]), null, null),
            Skills => new PbiStepTarget(setting, adoId, SkillNamesOf(target["add"]), NamesOf(target["remove"]), null, null),
            Branch => new PbiStepTarget(setting, adoId, [], [], TextOf(target["branch"]), TextOf(target["base"])),
            _ => null,
        };
    }

    private static bool TryAdoIdOf(JsonObject target, out int adoId)
    {
        adoId = 0;

        return target["adoId"] is JsonValue value && value.TryGetValue(out adoId) && adoId > 0;
    }

    private static List<string> NamesOf(JsonNode? list) => (list as JsonArray ?? []).Select(TextOf).OfType<string>().ToList();

    private static List<string> SkillNamesOf(JsonNode? list) => (list as JsonArray ?? []).Select(skill => TextOf((skill as JsonObject)?["name"])).OfType<string>().ToList();

    private static string? TextOf(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}
