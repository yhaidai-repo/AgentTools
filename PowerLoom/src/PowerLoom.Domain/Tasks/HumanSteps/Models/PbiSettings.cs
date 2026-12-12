namespace PowerLoom.Domain.Tasks.HumanSteps.Models;

// What a PBI has saved now, for the settings a human task's step can ask for.
public sealed record PbiSettings(IReadOnlySet<string> RepoNames, IReadOnlySet<string> SkillNames, string? Branch, string? Base);
