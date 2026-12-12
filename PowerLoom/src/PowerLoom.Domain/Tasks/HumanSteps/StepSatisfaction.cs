using PowerLoom.Domain.Tasks.HumanSteps.Models;

namespace PowerLoom.Domain.Tasks.HumanSteps;

// Whether a PBI already has what a pbi.repos, pbi.skills or pbi.branch step asks for.
public static class StepSatisfaction
{
    // What is set, as the step's answer says it, or null while the step is not met (or its PBI is gone).
    public static string? NoteOf(PbiStepTarget target, IReadOnlyDictionary<int, PbiSettings> settings)
    {
        if (!settings.TryGetValue(target.AdoId, out var pbi))
            return null;

        return target.Setting switch
        {
            PbiStepTargets.Repos => ListNote(target, pbi.RepoNames, "repos"),
            PbiStepTargets.Skills => ListNote(target, pbi.SkillNames, "skills"),
            PbiStepTargets.Branch => BranchNote(target, pbi),
            _ => null,
        };
    }

    private static string? ListNote(PbiStepTarget target, IReadOnlySet<string> kept, string what)
    {
        var isMet = target.Add.All(kept.Contains) && !target.Remove.Any(kept.Contains);
        var parts = new[] { Part("include", target.Add), Part("leave out", target.Remove) }.OfType<string>();

        return isMet ? $"PBI-{target.AdoId} {what} {string.Join("; ", parts)}" : null;
    }

    private static string? Part(string verb, IReadOnlyList<string> names) => names.Count == 0 ? null : $"{verb} {string.Join(", ", names)}";

    private static string? BranchNote(PbiStepTarget target, PbiSettings pbi)
    {
        var isMet = pbi.Branch == target.Branch && (target.Base is null || pbi.Base == target.Base);
        var from = target.Base is null ? "" : $" from {target.Base}";

        return isMet ? $"PBI-{target.AdoId} work branch is {target.Branch}{from}" : null;
    }
}
